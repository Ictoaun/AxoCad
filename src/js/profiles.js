    /*fab-start*/
    // XY is still in slab coordinates here. Integer offsets let openings
    // contract as outer rings expand, including islands in negative space.
    const profileGrid=1e7;
    const rectProfile=(x,y,u,v)=>[[[[x,y],[u,y],[u,v],[x,v]]]];
    const mapProfile=(m,fn)=>m.map(poly=>poly.map(r=>r.map(fn)));
    function clipPaths(m,scale){
      const paths=[];
      for(const poly of m)poly.forEach((r,i)=>{
        const path=r.map(([x,y])=>{
          if(!Number.isFinite(x+y)||Math.max(Math.abs(x),Math.abs(y))*scale>4e14)throw Error("Profile outside numeric range");
          return {X:Math.round(x*scale),Y:Math.round(y*scale)};
        });
        if(ClipperLib.Clipper.Orientation(path)!==(i===0))path.reverse();
        paths.push(path);
      });
      return paths;
    }
    function fromTree(tree,scale){
      const convert=n=>n.Contour().map(q=>[q.X/scale,q.Y/scale]);
      const result=[];
      for(let n=tree.GetFirst();n;n=n.GetNext())if(!n.IsHole())
        result.push([convert(n),...n.Childs().map(convert)]);
      return result;
    }
    function profileOp(op,a,b=[],scale=profileGrid){
      if(!a.length||(!b.length&&op===0))return [];
      if(!b.length&&op===2)return a;
      const c=new ClipperLib.Clipper(2),tree=new ClipperLib.PolyTree();
      c.AddPaths(clipPaths(a,scale),0,true);
      if(b.length)c.AddPaths(clipPaths(b,scale),1,true);
      if(!c.Execute(op,tree,1,1))throw Error("Could not resolve a profile. Check the input rings.");
      return fromTree(tree,scale);
    }
    const meetProfiles=(a,b)=>profileOp(0,a,b);
    const joinProfiles=(...m)=>profileOp(1,m.flat());
    const subtractProfiles=(a,b)=>profileOp(2,a,b);
    function offsetProfile(m,d,scale=profileGrid){
      if(!m.length||!d)return m;
      const offset=new ClipperLib.ClipperOffset(3),tree=new ClipperLib.PolyTree();
      offset.AddPaths(clipPaths(m,scale),ClipperLib.JoinType.jtMiter,ClipperLib.EndType.etClosedPolygon);
      offset.Execute(tree,d*scale);
      return fromTree(tree,scale);
    }

    // A bridge is an additional surface. Do not subtract its footprint
    // from the channel, ground-level transport or terrain beneath.
    function bridgeProfiles(layers,plate,widthScale=1){
      const groups=new Map();
      for(const l of layers)if(["road","rail","footpath"].includes(l.kind))for(const p of l.primitives){
        if(!p.bridge||p.referenceOnly)continue;
        const grade=Number.isFinite(p.grade)?p.grade:1,key=l.kind+"/"+grade;
        if(!groups.has(key))groups.set(key,{layer:l,grade,items:[]});
        groups.get(key).items.push(p);
      }
      const profiles=[];
      for(const {layer,grade,items} of [...groups.values()].sort((a,b)=>a.grade-b.grade)){
        const shape=cadTransport([{...layer,primitives:items}],plate,widthScale)[layer.kind];
        for(const poly of shape){
          const members=items.filter(p=>{
            // A deck polygon's edge midpoints can all lie on its union
            // boundary. Require positive area, avoiding an adjacent span.
            if(p.type==="poly")return polygonEngine.intersection([poly],[[p.points,...(p.holes||[])]]).length>0;
            const points=p.points||[[p.x1,p.y1],[p.x2,p.y2]];
            for(let i=1;i<points.length;i++){
              const a=points[i-1],b=points[i];
              if(fabInside([poly],(a[0]+b[0])/2,(a[1]+b[1])/2))return true;
            }
            return false;
          });
          profiles.push({layer,poly,grade,members});
        }
      }
      return profiles;
    }

    // Estimate elevation from the highest intersecting DEM vertex. The
    // small separation distinguishes overlapping surfaces in a drawing,
    // and is never used as a surveyed height or manufacturing dimension.
    function deckSurfaces(layers,plate,sample,dem,relief=1,widthScale=1,approaches=layers){
      const profiles=bridgeProfiles(layers,plate,widthScale);
      if(!profiles.length)return [];
      const done=[],nodes=new Set();
      for(const l of approaches)for(const p of l.primitives)if(!p.bridge&&!p.referenceOnly&&!p.buried&&p.type!=="poly"){
        for(const q of p.points||[[p.x1,p.y1],[p.x2,p.y2]])nodes.add(l.kind+"/"+cadKey(q));
      }
      for(const entry of profiles){
        const ring=entry.poly[0];
        let z=-Infinity;
        const probe=r=>{for(const q of r)z=Math.max(z,sample(...q));};
        probe(ring);
        if(dem)for(const piece of clipPolyToTerrainGrid(ring,state.terrain.gridSize))probe(piece);
        // ele is absolute and only comparable to a georeferenced DEM.
        // min_height is a relative lower bound. Neither layer nor maxheight
        // is a surveyed deck height. Never lower a span into terrain.
        const ground=z;
        for(const p of entry.members){
          if(Number.isFinite(p.deckMinM)&&p.deckMinM>0)z=Math.max(z,ground+p.deckMinM*relief/getMetersPerSlab());
          if(dem&&state.terrain.mode==="real"&&Number.isFinite(p.deckElevationM))
            z=Math.max(z,(p.deckElevationM-state.terrain.minM)*relief/getMetersPerSlab());
        }
        for(const prev of done)if(prev.grade<entry.grade&&polygonEngine.intersection([prev.poly],[entry.poly]).length)z=Math.max(z,prev.z+.02/getMetersPerSlab());
        entry.z=z>ground?z:ground+.02/getMetersPerSlab();
        entry.abutments=[];
        const kind=entry.layer.kind,seen=new Set();
        for(const p of entry.members){
          if(p.type==="poly")continue;
          const pts=p.points||[[p.x1,p.y1],[p.x2,p.y2]];
          for(const [a,b] of [[pts[0],pts[1]],[pts.at(-1),pts.at(-2)]]){
            const key=kind+"/"+cadKey(a);
            if(!nodes.has(key)||seen.has(key))continue;
            const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
            if(d<1e-8)continue;
            const w=(p.widthM||(kind==="road"?4.8:kind==="rail"?3:1.8))*(kind==="rail"?1:widthScale)/(2*getMetersPerSlab());
            // Clip to the real deck end. No pier or invented approach length.
            const points=[-w,w].map(t=>[a[0]-dy*t/d,a[1]+dx*t/d]);
            if(!points.every(q=>pointInPoly(...q,plate)))continue;
            const [l,r]=points;
            entry.abutments.push([[...l,sample(...l)],[...r,sample(...r)],[...r,entry.z],[...l,entry.z]]);
            seen.add(key);
          }
        }
        // An unmeasured simple span has two known ground contacts. Interpolate
        // between the actual approach cross-sections, retaining crossfall.
        // The ground is a lower bound only. Never trace the bed of a valley.
        // Keep explicit heights and complex/intersecting spans on the more
        // conservative level deck with separately modelled end walls.
        if(dem&&z===ground&&entry.abutments.length===2&&entry.members.length===1){
          const [first,last]=entry.abutments;
          const mid=p=>[(p[0][0]+p[1][0])/2,(p[0][1]+p[1][1])/2];
          const a=mid(first),b=mid(last),dx=b[0]-a[0],dy=b[1]-a[1],dd=dx*dx+dy*dy;
          const line=entry.members[0].points||[a,b];
          if(dd>1e-8&&line.every(([x,y])=>Math.abs((x-a[0])*dy-(y-a[1])*dx)<1e-6)){
            const n=state.terrain.gridSize;
            const station=(x,y)=>clamp(((x-a[0])*dx+(y-a[1])*dy)/dd,0,1);
            const height=(x,y)=>{
              const t=station(x,y),u=x-dx*t,v=y-dy*t;
              const chord=(1-t)*sample(u,v)+t*sample(u+dx,v+dy);
              return Math.max(sample(x,y),chord+4*t*(1-t)*.02*relief/getMetersPerSlab());
            };
            entry.heightAt=height;
            entry.faces=[];
            const emit=tri=>entry.faces.push(tri.map(([x,y])=>[x,y,height(x,y)]));
            // Split at both DEM creases and mid-span even on a coarse grid.
            const across=([x,y])=>station(x,y)-.5;
            for(const tri of capTriangles({points:ring,holes:entry.poly.slice(1)})){
              for(const part of clipPolyToTerrainGrid(ensureCCW(tri),n)){
                for(const side of [-1,1]){
                  const half=[];
                  for(let i=0;i<part.length;i++){
                    const p=part[i],q=part[(i+1)%part.length],u=across(p)*side,v=across(q)*side;
                    if(u>=0)half.push(p);
                    if(u*v<0)half.push([p[0]+(q[0]-p[0])*u/(u-v),p[1]+(q[1]-p[1])*u/(u-v)]);
                  }
                  for(let i=2;i<half.length;i++){
                    const face=[half[0],half[i-1],half[i]];
                    if(Math.abs(signedPolyArea(face))>1e-12)emit(face);
                  }
                }
              }
            }
            for(const contact of entry.abutments){
              contact[2][2]=contact[1][2];contact[3][2]=contact[0][2];
            }
            entry.z=entry.faces.reduce((peak,face)=>Math.max(peak,...face.map(p=>p[2])),ground);
          }
        }
        done.push(entry);
      }
      return done;
    }

    // Plan and CAD retain mapped support under a structure. Area accounting
    // operates on unions so shared walls and overlapping parts count once.
    function hardscapeAreas(layers,mps){
      const faces=kind=>layers.filter(l=>l.kind===kind).flatMap(l=>l.primitives.filter(p=>
        p.type==="poly"&&!p.bridge&&!(p.minH>0)&&!p.schematicWheel&&!p.referenceOnly).map(cadFace));
      const area=polys=>polys.reduce((s,poly)=>s+poly.reduce((a,r,i)=>a+(i?-1:1)*Math.abs(signedPolyArea(r)),0),0)*mps*mps;
      const paving=layers.filter(l=>l.kind==="hardscape").flatMap(l=>l.primitives.filter(p=>p.type==="poly"&&!p.bridge));
      const obstacles=k=>faces(k).map(([points,...holes])=>({type:"poly",points,holes}));
      const trace={};
      // Only nearby pairs enter a boolean. Arbitrary imported drawings
      // can have overlapping parcels, unlike the partitioned regional feed.
      const plain=paving.filter(p=>!p.regionalSurface);
      reconcileGround([plain],[],48*mps,trace,"paving");
      const open=plain.concat(paving.filter(p=>p.regionalSurface));
      const measure=()=>area(open.map(cadFace));
      const mappedM2=measure();
      reconcileGround([open],obstacles("building"),48*mps,trace,"analysis");
      const underBuildingsM2=Math.max(0,mappedM2-measure());
      reconcileGround([open],["water","rail","footpath","road"].flatMap(obstacles),48*mps,trace,"analysis");
      if(trace.unresolved)throw Error("Unresolved intersections in area calculation");
      return {mappedM2,underBuildingsM2,exposedM2:measure()};
    }

    function surfacePartition(master){
      const priority=['water','rail','footpath','road','hardscape','beach','green'];
      let available=[[master.plate]];
      const groups=[];
      const take=(layer,shapes,fill)=>{
        if(!shapes.length||!available.length)return;
        const region=polygonEngine.intersection(available,shapes);
        if(!region.length)return;
        available=polygonEngine.difference(available,shapes);
        groups.push({layer,region,fill});
      };
      for(const kind of priority)for(const l of (master.ground||master.layers).filter(l=>l.kind===kind)){
        const batches=new Map();
        for(const p of l.primitives)if(p.type==="poly"){
          const key=kind==="green"&&!l.customColor?p.fill:"";
          if(!batches.has(key))batches.set(key,[]);
          batches.get(key).push(cadFace(p));
        }
        for(const [key,shapes] of batches)take(l,shapes,key);
      }
      return {groups,available};
    }

    // Clip polygons *before* triangulation. A long diagonal across a large
    // lake should never be chopped into thin strips in every crossed cell.
    function terrainProfiles(region,n,emit){
      const axis=i=>-50+i*100/(n-1);
      const draw=shape=>{
        for(const [points,...holes] of shape)for(const tri of improveTriangles(capTriangles({points,holes})))emit(tri);
      };
      if(!n)return draw(region);
      function visit(shape,x,y,u,v){
        if(!shape.length)return;
        const a=axis(x),b=axis(y),c=axis(u),d=axis(v);
        if(u-x===1&&v-y===1){
          const upper=[[[[a,b],[c,b],[c,d]]]];
          draw(meetProfiles(shape,upper));
          draw(subtractProfiles(shape,upper));return;
        }
        const across=u-x>=v-y,i=across?(x+u)>>1:u,j=across?v:(y+v)>>1;
        const box=rectProfile(a,b,axis(i),axis(j));
        visit(meetProfiles(shape,box),x,y,i,j);
        visit(subtractProfiles(shape,box),across?i:x,across?y:j,u,v);
      }
      visit(region,0,0,n-1,n-1);
    }

    // Flip an internal diagonal only inside one planar DEM face and only
    // when both replacement triangles are inside the original convex quad.
    function improveTriangles(tris){
      const quality=(a,b,c)=>{
        const d=(u,v)=>(u[0]-v[0])**2+(u[1]-v[1])**2;
        return signedPolyArea([a,b,c])/Math.max(1e-30,d(a,b),d(b,c),d(c,a));
      };
      for(let pass=0;pass<5&&tris.length>1;pass++){
        const edges=new Map(),changed=new Set();
        for(const [i,t] of tris.entries()){
          for(let j=0;j<3;j++){
            const a=t[j],b=t[(j+1)%3],c=t[(j+2)%3],key=cadEdge(a,b),other=edges.get(key);
            if(!other){edges.set(key,[i,c]);continue;}
            const [k,d]=other;
            if(changed.has(k))continue;
            const before=Math.min(quality(a,b,c),quality(b,a,d));
            if(Math.min(quality(a,d,c),quality(b,c,d))<=before+1e-12)continue;
            tris[i]=[a,d,c];tris[k]=[b,c,d];changed.add(i);changed.add(k);break;
          }
        }
        if(!changed.size)break;
      }
      return tris;
    }

    function cleanCutProfile(m,mm,warnings){
      // Numeric repair only. A boolean result can fold back on itself within
      // a fraction of a micron along two nearly identical source segments.
      const scale=Math.max(1e6,Math.round(mm*1e5));
      const weld=shape=>shape.map(poly=>poly.map(r=>{
        const path=clipPaths([[r]],scale)[0];
        return ClipperLib.Clipper.CleanPolygon(path,3).map(q=>[q.X/scale,q.Y/scale]);
      }).filter((r,i)=>i===0||r.length>=3)).filter(p=>p[0].length>=3);
      const cleaned=weld(profileOp(1,weld(m),[],scale));
      if(cleaned.flat().length!==m.flat().length)warnings.push("Resolved collapsed or touching paths within the tool coordinate grid. Compare small details with the master plan.");
      return cleaned;
    }
