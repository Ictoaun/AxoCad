    // Export coordinates remain in the original 96-unit site frame until
    // serialization. One physical transform, north up, for all drawing formats.
    const cadKinds={building:"Buildings",rail:"Rails",footpath:"C-PATH",road:"C-ROAD",hardscape:"Hardscape",green:"Green Space",beach:"Beach",water:"Water"};
    const cadRound=x=>+x.toFixed(7);
    const cadKey=q=>q.map(cadRound).join(",");
    const cadEdge=(a,b)=>[cadKey(a),cadKey(b)].sort().join("/");
    const cadSitePlate=()=>buildClipPolygon(48,state.siteClipShape||"square");
    const cadFace=p=>[p.points,...(p.holes||[])];
    // Assemble metric strips. Only the uncovered outside sector belongs to
    // a bend. A whole joint disc adds material behind a narrow continuation.
    function cadTransport(layers,plate,widthScale=1,groundOnly=false,mps=getMetersPerSlab()){
      const result={};
      for(const kind of ["road","footpath","rail"]){
        const shapes=[],ends=new Map(),strips=[],through=new Set();
        for(const l of layers)if(l.kind===kind)for(const p of l.primitives){
          if(p.referenceOnly||p.buried)continue;
          if(p.type==="poly"){if(!(groundOnly&&p.bridge))shapes.push(cadFace(p));continue;}
          const source=p.type==="line"?[[p.x1,p.y1],[p.x2,p.y2]]:p.points;
          if(!source||source.length<2)continue;
          const points=source.filter((b,i)=>!i||Math.hypot(b[0]-source[i-1][0],b[1]-source[i-1][1])>1e-8);
          if(points.length<2)continue;
          const w=(p.widthM||(kind==="road"?4.8:kind==="rail"?3:1.8))*(kind==="rail"?1:widthScale)/(2*mps);
          for(const [a,b] of [[points[0],points[1]],[points.at(-1),points.at(-2)]]){
            const key=cadKey(a);
            if(!ends.has(key))ends.set(key,[]);
            ends.get(key).push({a,b,w,bridge:p.bridge});
          }
          for(let i=1;i<points.length-1;i++)through.add(cadKey(points[i]));
          if(points.length>2&&cadKey(points[0])===cadKey(points.at(-1)))through.add(cadKey(points[0]));
          if(groundOnly&&p.bridge)continue;
          strips.push({points,w});
        }
        const groups=new Map();
        for(const {points,w} of strips){
          const closed=points.length>2&&cadKey(points[0])===cadKey(points.at(-1));
          const end=closed?ClipperLib.EndType.etClosedLine:ClipperLib.EndType.etOpenButt;
          const d=Math.max(1,Math.round(w*profileGrid));
          if(!groups.has(d))groups.set(d,new ClipperLib.ClipperOffset(2,Math.max(1,d*.006)));
          const path=points.map(([x,y])=>({X:Math.round(x*profileGrid),Y:Math.round(y*profileGrid)}));
          groups.get(d).AddPath(path,ClipperLib.JoinType.jtRound,end);
        }
        for(const [delta,offset] of groups){
          const tree=new ClipperLib.PolyTree();offset.Execute(tree,delta);
          for(const poly of fromTree(tree,profileGrid))shapes.push(poly);
        }
        for(const [key,list] of ends){
          const {a}=list[0];
          if(through.has(key)||groundOnly&&list.every(t=>t.bridge))continue;
          if(list.length===1){
            if(!list[0].bridge)shapes.push([Array.from({length:24},(_,i)=>[
              a[0]+list[0].w*Math.cos(i*Math.PI/12),a[1]+list[0].w*Math.sin(i*Math.PI/12)])]);
            continue;
          }
          for(const t of list)t.angle=Math.atan2(t.b[1]-a[1],t.b[0]-a[0]);
          list.sort((s,t)=>s.angle-t.angle);
          for(let i=0;i<list.length;i++){
            const u=list[i],v=list[(i+1)%list.length];
            const arc=v.angle-u.angle+(i===list.length-1?2*Math.PI:0)-Math.PI;
            if(arc<1e-7||groundOnly&&u.bridge&&v.bridge)continue;
            // Opposing butt ends already meet. Interpolate *only* between
            // the two outside shoulders. Never snap arbitrary nearby roads.
            // Use the same rounded end normal as ClipperOffset. Independent
            // floating point rounding here produces hairline loops at the seam.
            const shoulder=(edge,side)=>{
              const [x,y]=edge.a.map(v=>Math.round(v*profileGrid)),[u,v]=edge.b.map(t=>Math.round(t*profileGrid));
              const d=side*Math.round(edge.w*profileGrid)/Math.max(1,Math.hypot(u-x,v-y));
              return [Math.round(x-(v-y)*d)/profileGrid,Math.round(y+(u-x)*d)/profileGrid];
            };
            const n=Math.ceil(arc/(Math.PI/12)),sector=[a];
            for(let j=0;j<=n;j++){
              const t=j/n,theta=u.angle+Math.PI/2+arc*t,r=u.w+(v.w-u.w)*t;
              sector.push(j===0?shoulder(u,1):j===n?shoulder(v,-1):[a[0]+r*Math.cos(theta),a[1]+r*Math.sin(theta)]);
            }
            // Extend into the existing strips to overlap their grid-rounded
            // butt edges. These points are strictly inside the two shoulders.
            const inside=edge=>{
              const d=Math.min(edge.w*.04,Math.hypot(edge.b[0]-a[0],edge.b[1]-a[1])*.25);
              return [a[0]+d*Math.cos(edge.angle),a[1]+d*Math.sin(edge.angle)];
            };
            sector[0]=inside(u);
            sector.push(inside(v));
            shapes.push([sector]);
          }
        }
        result[kind]=shapes.length?meetProfiles(shapes,[[plate]]):[];
      }
      return result;
    }

    function masterSite(){
      const plate=cadSitePlate(),layers=presentationLayers().filter(l=>l.visible).map(l=>l.kind==="rail"?{...l,primitives:l.primitives.filter(p=>!p.referenceOnly)}:l),notes=[];
      const transport=cadTransport(layers,plate);
      const polygons=transport=>layers.map(l=>{
        if(!transport[l.kind])return l;
        // These rings come from the integer profile engine. A tiny valid
        // opening must never invalidate the entire connected street network.
        // Check topology on the exact grid used to produce the intersection,
        // before returning to slab coordinates. Do not fill or omit holes.
        const parts=[];
        for(const poly of transport[l.kind]){
          const grid=poly.map(r=>r.map(([x,y])=>[Math.round(x*profileGrid),Math.round(y*profileGrid)]));
          const [face]=polygonParts([grid]);
          if(!face)throw Error("Invalid "+l.kind+" boundary in the master network. Check source geometry before export.");
          const restore=r=>r.map(([x,y])=>[x/profileGrid,y/profileGrid]);
          parts.push({points:restore(face.points),holes:face.holes.map(restore)});
        }
        return {...l,primitives:parts.map(p=>({...p,type:"poly"}))};
      });
      const mapped=polygons(transport);
      const bridgeLayers=layers.filter(l=>["road","footpath","rail"].includes(l.kind)).map(l=>({...l,primitives:l.primitives.filter(p=>p.bridge)}));
      const spans=bridgeLayers.some(l=>l.primitives.length);
      const ground=spans?polygons(cadTransport(layers,plate,1,true)):mapped;
      if(spans)notes.push("Tagged decks are separate in 3D. Levels use terrain and mapped constraints where available. Check approach grades.");
      const credits=sourceCredits(state.dataSources);
      if(/^Terrarium/.test(state.terrain.sourceLabel||"")&&state.terrain.heightsM)
        credits.push("Elevation via Mapzen Terrain Tiles / AWS | github.com/tilezen/joerd/blob/master/docs/attribution.md",
          "European elevation from EU-DEM using Copernicus data, funded by the European Union.",
          "UK elevation © Environment Agency copyright and/or database right 2015. All rights reserved.",
          "Global SRTM and GMTED2010 courtesy USGS. ETOPO1 courtesy NOAA.");
      const features=layers.flatMap(l=>l.primitives);
      if(features.some(p=>p.buildingShape==="sphere"))notes.push("Spherical profile reconstructed from the mapped envelope and vertical interval. Print and laser profiles use simplified massing.");
      if(features.some(p=>p.schematicWheel))notes.push("Wheel rim is schematic. Plan shows mapped envelope. Omitted from manufacturing.");
      return {layers:mapped,plate,notes,credits,
        bridgeLayers,ground,approaches:layers.filter(l=>["road","footpath","rail"].includes(l.kind)),
        span:96*getMetersPerSlab(),
        reference:{origin:"Site centre, east X, north Y",latitude:state.geoLat,longitude:state.geoLon,
          projection:"Local site approximation. Use GeoJSON for geographic coordinates.",terrainSource:state.terrain.sourceLabel||null,
          verticalOriginM:state.terrain.heightsM?state.terrain.minM:null},
        sourceCounts:{visible:features.length,railTracks:layers.filter(l=>l.kind==="rail").reduce((n,l)=>n+l.primitives.length,0),
          bridgeFeatures:features.filter(p=>p.bridge).length,sourceReferences:features.filter(p=>p.sourceRef).length,buildingParts:features.filter(p=>p.buildingPart).length,estimatedRoofs:features.filter(p=>p.estimatedRoof).length,
          interpolatedTerrainNodes:state.terrain.interpolatedNodes||0,acquisition:state.siteEvidence||null,estimatedHeights:features.filter(p=>p.estimatedHeight).length,
          estimatedWidths:features.filter(p=>p.estimatedWidth).length,estimatedCover:features.filter(p=>p.estimatedCover).length}};
    }

    // Clip the actual NW-SE DEM triangles to the mapped plate. Count shared
    // edges once, retaining each boundary vertex for the skirt and sectioning.
    function siteTerrainMesh(plate=cadSitePlate()){
      const t=state.terrain;
      if(!t.heightsM?.length)throw Error("Load terrain first in Analysis → 3D Topography.");
      const vertices=new Map(),triangles=[],rim=new Map();
      const vertex=q=>{
        const id=cadKey(q);
        if(!vertices.has(id))vertices.set(id,[...q.map(cadRound),sampleTerrainM(...q)]);
        return vertices.get(id);
      };
      let min=Infinity,max=-Infinity;
      for(const part of clipPolyToTerrainGrid(plate,t.gridSize)){
        const points=repairSiteRing(part).map(vertex);
        for(let j=1;j<points.length-1;j++){
          const tri=[points[0],points[j],points[j+1]];
          if(Math.abs(signedPolyArea(tri))<1e-11)continue;
          triangles.push(tri);
          for(let k=0;k<3;k++){
            const a=tri[k],b=tri[(k+1)%3],id=cadEdge(a,b);
            min=Math.min(min,a[2]);max=Math.max(max,a[2]);
            if(!rim.delete(id))rim.set(id,[a,b]);
          }
        }
      }
      if(!triangles.length||!Number.isFinite(min+max))throw Error("Invalid terrain grid");
      return {triangles,rim:[...rim.values()],min,max};
    }

    function checkCAD(data,tolerance=0){
      const counts={paths:data.paths.length,faces:data.faces.length,lines:data.lines.length,invalid:0,duplicates:0,
        openCuts:0,selfIntersections:0,degenerate:0,smallProfiles:0,zeroLength:0};
      const errors=[],warnings=[...(data.notes||[])],seen=new Set();
      const finite=pts=>pts.every(p=>p.every(Number.isFinite));
      const add=key=>{if(seen.has(key))counts.duplicates++;seen.add(key);};
      for(const p of data.paths){
        const pts=p.points;
        if(!finite(pts)){counts.invalid++;continue;}
        if(p.layer==="Cut"&&!p.closed)counts.openCuts++;
        if(p.closed&&!isSimpleRing(pts)){
          // A scale-dependent minimum area is not a self-intersection. Verify
          // small profiles at the actual six-decimal drawing precision.
          const scaled=pts.map(([x,y])=>[Math.round(x*1e6),Math.round(y*1e6)]);
          if(!isSimpleRing(scaled))counts.selfIntersections++;
        }
        if(p.closed&&tolerance){
          const bounds=faceBounds(p),perimeter=pts.reduce((a,q,i)=>a+Math.hypot(q[0]-pts[(i+1)%pts.length][0],q[1]-pts[(i+1)%pts.length][1]),0);
          if(Math.min(bounds[2]-bounds[0],bounds[3]-bounds[1],2*Math.abs(signedPolyArea(pts))/perimeter)<tolerance)counts.smallProfiles++;
        }
        const segments=[];
        for(let i=0;i<pts.length-(p.closed?0:1);i++){
          const a=pts[i],b=pts[(i+1)%pts.length];
          if(cadKey(a)===cadKey(b))counts.zeroLength++;
          segments.push(cadEdge(a,b));
        }
        add(p.layer+"|"+segments.sort().join(";"));
      }
      const incidence=new Map();
      for(const {points,layer} of data.faces){
        if(!finite(points)){counts.invalid++;continue;}
        const [a,b,c]=points;
        const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
        if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])<1e-12)counts.degenerate++;
        add(layer+":"+points.map(cadKey).sort().join("/"));
        if(layer.startsWith("A-MASS-"))for(let j=0;j<3;j++){
          const x=points[j],y=points[(j+1)%3],id=cadEdge(x,y),e=incidence.get(id)||[0,0];
          e[0]++;e[1]+=cadKey(x)<cadKey(y)?1:-1;incidence.set(id,e);
        }
      }
      if(incidence.size){
        const values=[...incidence.values()];
        counts.badBuildingEdges=values.filter(([n,d])=>n!==2||d!==0).length;
        counts.openBuildingEdges=values.filter(([n])=>n===1).length;
        counts.sharedBuildingEdges=values.filter(([n])=>n>2).length;
        counts.reversedBuildingEdges=values.filter(([n,d])=>n===2&&d!==0).length;
      }
      for(const l of data.lines){
        if(!finite([l.a,l.b]))counts.invalid++;
        if(cadKey(l.a)===cadKey(l.b))counts.zeroLength++;
        add(l.layer+"|"+cadEdge(l.a,l.b));
      }
      for(const k of ["invalid","openCuts","zeroLength","selfIntersections","degenerate"])if(counts[k])errors.push(k+" "+counts[k]);
      for(const k of ["duplicates","smallProfiles","badBuildingEdges"])if(counts[k])warnings.push(k+" "+counts[k]);
      return {units:data.units===4?"mm":"m",layers:data.layers.map(l=>l[0]),counts,errors,warnings};
    }


    function drawingBounds(data){
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      function take(q){
        for(let j=0;j<3;j++){
          const v=q[j]??0;
          if(!Number.isFinite(v))throw Error("Invalid drawing extent");
          lo[j]=Math.min(lo[j],v);hi[j]=Math.max(hi[j],v);
        }
      }
      for(const p of data.paths)for(const q of p.points)take(q);
      for(const f of data.faces)for(const q of f.points)take(q);
      for(const l of data.lines){take(l.a);take(l.b);}
      return lo.every(Number.isFinite)?[lo,hi]:[[0,0,0],[0,0,0]];
    }
