    // Material arithmetic stays in the same local XY frame as the DEM until
    // the one conversion to millimetres. MultiPolygons include negative rings.
    const fabMinus=(a,b)=>a.length&&b.length?polygonEngine.difference(a,b):a;
    const fabMeet=(a,b)=>a.length&&b.length?polygonEngine.intersection(a,b):[];
    const fabRings=m=>m.flatMap(poly=>poly.map(repairSiteRing));
    const fabInside=(shape,x,y)=>shape.some(([outer,...holes])=>pointInPoly(x,y,outer)&&!holes.some(h=>pointInPoly(x,y,h)));
    const fabArea=m=>m.reduce((s,p)=>s+p.reduce((a,r,i)=>a+(i?-1:1)*Math.abs(signedPolyArea(r)),0),0);

    // Clip each crossed NW-SE elevation triangle at a constant height.
    // Collapse uninterrupted full cells into strips before the boolean union.
    function sliceDEM(level,plate,t=state.terrain){
      const n=t.gridSize,h=t.heightsM,step=100/(n-1),coord=i=>-50+i*step;
      const shapes=[];
      function partial(tri){
        const ring=[];
        for(let j=0;j<3;j++){
          let a=tri[j],b=tri[(j+1)%3];
          if(a[2]>=level)ring.push(a.slice(0,2));
          if((a[2]>=level)===(b[2]>=level))continue;
          if(a[2]>b[2])[a,b]=[b,a];
          const f=(level-a[2])/(b[2]-a[2]);
          ring.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]);
        }
        if(ring.length>=3&&Math.abs(signedPolyArea(ring))>1e-12)shapes.push([ring]);
      }
      for(let y=0;y<n-1;y++){
        let start=null;
        const lo=coord(y),hi=coord(y+1);
        for(let x=0;x<n;x++){
          const i=y*n+x,a=h[i],b=h[i+1],c=h[i+n+1],d=h[i+n],u=coord(x),v=coord(x+1);
          if(x<n-1&&Math.min(a,b,c,d)>=level){start??=u;continue;}
          if(start!==null){shapes.push([[[start,lo],[u,lo],[u,hi],[start,hi]]]);start=null;}
          if(x===n-1||Math.max(a,b,c,d)<level)continue;
          partial([[u,lo,a],[v,lo,b],[v,hi,c]]);
          partial([[u,lo,a],[v,hi,c],[u,hi,d]]);
        }
      }
      return fabMeet(shapes,[[plate]]);
    }

    // Split engraving at every material edge, including collinear portions.
    // Assign each interval once to its uppermost owner. Recheck in the output
    // coordinate system so rounding or a reversed transform cannot go unnoticed.
    function fabBoundary(stack){
      const edges=[];
      for(const sheet of stack)for(const ring of fabRings(sheet.shape))ring.forEach(([x,y],j)=>{
        const [u,v]=ring[(j+1)%ring.length];
        edges.push({x,y,u,v,sheet,minX:Math.min(x,u),maxX:Math.max(x,u),minY:Math.min(y,v),maxY:Math.max(y,v)});
      });
      const index=makeSiteIndex(edges);
      return function(a,b,emit){
        const [x,y]=a,dx=b[0]-x,dy=b[1]-y,len=dx*dx+dy*dy;
        if(len<1e-16)return;
        const ts=[0,1],overlap=[];
        for(const e of index?.query(...a,...b)??edges){
          const rx=e.x-x,ry=e.y-y,sx=e.u-e.x,sy=e.v-e.y,d=dx*sy-dy*sx;
          if(Math.abs(d)<1e-11){
            if(Math.abs(rx*dy-ry*dx)>1e-8*Math.sqrt(len))continue;
            const t=(rx*dx+ry*dy)/len,u=t+(sx*dx+sy*dy)/len;
            const l=Math.max(0,Math.min(t,u)),r=Math.min(1,Math.max(t,u));
            if(r>l){ts.push(l,r);overlap.push([l,r,e.sheet]);}
          }else{
            const t=(rx*sy-ry*sx)/d,u=(rx*dy-ry*dx)/d;
            if(t>0&&t<1&&u>=-1e-9&&u<=1+1e-9)ts.push(t);
          }
        }
        ts.sort((a,b)=>a-b);
        const at=t=>[x+t*dx,y+t*dy];
        for(let i=1;i<ts.length;i++){
          const l=ts[i-1],r=ts[i],m=(l+r)/2;
          if((r-l)*Math.sqrt(len)<1e-7)continue;
          const q=at(m);
          for(let j=stack.length-1;j>=0;j--){
            const sheet=stack[j];
            if(overlap.some(([l,r,s])=>s===sheet&&m>=l&&m<=r))break;
            if(fabInside(sheet.shape,...q)){emit(sheet,at(l),at(r));break;}
          }
        }
      };
    }

    // Canonical support lines allow reverse and partial coincident passes
    // to be subtracted, without suppressing a crossing at a single point.
    function uniqueStrokes(){
      const occupied=new Map();
      return (a,b,emit)=>{
        const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
        if(l<1e-7)return;
        const sign=(Math.abs(dx)>Math.abs(dy)?dx:dy)<0?-1:1;
        const x=dx/l*sign,y=dy/l*sign,c=x*a[1]-y*a[0],key=cadKey([x,y,c]);
        const t=x*a[0]+y*a[1],u=x*b[0]+y*b[1];
        const lo=Math.min(t,u),hi=Math.max(t,u),intervals=occupied.get(key)||[];
        let cursor=lo;
        const at=s=>[x*s-y*c,y*s+x*c];
        for(const [i,j] of intervals){
          if(i>cursor+1e-7)emit(at(cursor),at(Math.min(i,hi)));
          cursor=Math.max(cursor,j);if(cursor>=hi-1e-7)break;
        }
        if(hi>cursor+1e-7)emit(at(cursor),at(hi));
        intervals.push([lo,hi]);intervals.sort((a,b)=>a[0]-b[0]);occupied.set(key,intervals);
      };
    }

    // Two optional pilot holes connect the foundation to the first ply.
    // Both must be concealed by an uncut second ply. Reject any candidate
    // near a boundary or in a visible feature, even if engraving is off.
    function pilotPair(stack,master,o,mm){
      if(!o.base||stack.length<3||o.pin<o.tolerance)return [];
      const r=o.pin/(2*mm),margin=r+Math.max(2*o.tolerance,2*o.stock,2*o.base)/mm;
      const seats=stack.slice(0,3).map(s=>({shape:s.shape,rings:fabRings(s.shape)}));
      const features=master.layers.flatMap(l=>l.primitives.map(p=>{
        const points=p.type==="line"?[[p.x1,p.y1],[p.x2,p.y2]]:p.points;
        return points?.length?{points,b:faceBounds({points}),area:p.type==="poly"}:null;
      }).filter(Boolean));
      const pair=[];
      for(let y=-42;y<=42;y+=6)for(let x=-42;x<=42;x+=6){
        const q=[x,y];
        if(pair.length&&Math.hypot(x-pair[0][0],y-pair[0][1])<Math.max(48,2*margin))continue;
        const near=ring=>projectToBoundary(q,ring).distance<margin;
        if(seats.some(s=>!fabInside(s.shape,x,y)||s.rings.some(near)))continue;
        if(features.some(({points,b,area})=>x>b[0]-margin&&x<b[2]+margin&&y>b[1]-margin&&y<b[3]+margin&&
          ((area&&pointInPoly(x,y,points))||near(points))))continue;
        pair.push(q);if(pair.length===2)return pair;
      }
      return [];
    }

    const fabDefaults={scale:500,stock:3,width:600,length:400,base:3,vertical:1,datum:null,
      treatment:"engrave",depth:3,cutBase:false,waterLine:true,buildings:"engrave",engrave:true,
      tolerance:.3,pin:0,bridges:false,registration:false,annotations:false,colours:[1,5,3,6,4],weight:5};
    const fabOps=["Cut","Engrave","Score","Registration","Assembly"];
    function fabricate(settings={},master=masterSite()){
      const start=performance.now(),o={...fabDefaults,...settings};
      for(const k of ["scale","stock","width","length","vertical","tolerance","depth"])
        if(!(o[k]>0&&Number.isFinite(o[k])))throw Error("Enter a positive value for "+k);
      if(!Number.isFinite(o.pin)||o.pin<0)throw Error("Check pin diameter");
      if(!Number.isFinite(o.base)||o.base<0)throw Error("Check base thickness");
      if(o.datum!==null&&!Number.isFinite(o.datum))throw Error("Check elevation datum");
      const mesh=siteTerrainMesh(master.plate),datum=o.datum??mesh.min;
      const mm=1000*getMetersPerSlab()/o.scale,span=cadRound(mm*96);
      const point=([x,y])=>[cadRound(x*mm),cadRound(-y*mm)];
      const interval=o.stock*o.scale/1000/o.vertical;
      const count=1+Math.floor((mesh.max-datum)/interval+1e-10);
      if(count<1)throw Error("Datum above site. Lower it to include terrain.");
      if(count>120||count*state.terrain.gridSize**2>5500000)throw Error("Too many slices. Increase stock thickness or scale denominator.");
      const warnings=[...master.notes],errors=[],layers=fabOps.map((name,i)=>[name,o.colours[i],o.weight]);
      if(state.terrain.mode!=="real")warnings.push("Custom or demonstration elevations. Confirm source and datum.");
      const faces=kind=>master.layers.filter(l=>l.kind===kind).flatMap(l=>l.primitives.filter(p=>p.type==="poly"));
      const waterFaces=faces("water"),buildings=faces("building"),plate=[[master.plate]];
      const water=fabMeet(waterFaces.map(cadFace),plate);
      const pocket=o.treatment!=="engrave"&&water.length>0;
      if(!water.length&&o.treatment!=="engrave")warnings.push("No visible water polygons for the recess.");
      if(waterFaces.some(p=>p.estimatedWidth||p.generalized||p.waterType==="satellite-classified water"))warnings.push("Water includes estimated or generalised boundaries.");
      const depth=pocket?Math.max(1,Math.ceil(o.depth/o.stock-1e-10)):0;
      const raw=[];
      for(let i=0;i<count;i++){
        const z=datum+i*interval;
        const part=z<=mesh.min?plate:sliceDEM(z,master.plate);
        if(!part.length)break;
        raw.push(part);
      }
      if(!raw.length)throw Error("No material intersects this datum.");
      const sheets=[],stack=[],inserts=[],parts=[],schedule=[];
      function sheet(id,shape,thickness,z=null){
        const data={id,shape,thickness,z,paths:[],lines:[],faces:[],layers,units:4,credits:master.credits};
        for(const ring of fabRings(shape)){
          const points=ring.map(point);
          if(points.length<3)throw Error("Collapsed cut on "+id);
          data.paths.push({points,closed:true,layer:"Cut"});
        }
        sheets.push(data);return data;
      }
      if(o.base)stack.push(sheet("Base_Plate",o.cutBase?fabMinus(plate,water):plate,o.base));
      if(o.cutBase&&o.base)warnings.push("Structural base is explicitly cut through at water.");
      const code=i=>String(i+1).padStart(2,"0");
      const terrain=[];
      for(let i=0;i<raw.length;i++){
        // Remove at most the top N plies at every mapped water position.
        const remove=pocket?fabMinus(water,raw[i+depth]||[]):[];
        const shape=fabMinus(raw[i],remove);
        if(!shape.length)break;
        const s=sheet("Terrain_"+code(i),shape,o.stock,cadRound(datum+i*interval));
        stack.push(s);terrain.push(s);
      }
      if(!terrain.length)throw Error("No terrain remains. Check water, datum and material thickness.");
      if(pocket){
        warnings.push("Recess is a fabrication choice, limited by local stack thickness. No bathymetry.");
        if(!o.base||o.cutBase)warnings.push("Water openings may need a separate support.");
        if(o.treatment==="insert"){
          if(depth===1||!raw[depth-1]||fabArea(fabMinus(fabMeet(water,raw[0]),raw[1]||[]))>1e-6)
            warnings.push("An insert can finish flush where only one ply is removed.");
          // One insert per supporting level, including water over the base.
          for(let i=0;i<raw.length;i++){
            const band=fabMinus(i===0?raw[0]:raw[i+depth-1]||[],raw[i+depth]||[]);
            const piece=fabMeet(water,band);
            if(piece.length)inserts.push(sheet("Water_Insert"+(i?"_"+code(i):""),piece,o.stock,cadRound(datum+i*interval)));
          }
          warnings.push("Inserts use one ply. Allow clearance and check any step between pieces.");
        }
      }
      if(o.buildings==="parts"&&buildings.length){
        const footprints=fabMeet(buildings.map(cadFace),plate);
        if(footprints.length)parts.push(sheet("Buildings",footprints,o.stock));
        buildings.forEach((p,i)=>{
          const h=cadRound((p.h||0)*getMetersPerSlab()),base=terrainBuildingDatum(p,true);
          schedule.push([i+1,...point(p.points[0]),h,p.estimatedHeight?"estimated":"source or unspecified",Math.max(1,Math.round(h*1000/o.scale/o.stock)),cadRound((base.max-base.min)*getMetersPerSlab())]);
        });
        warnings.push("One footprint ply. Touching footprints are combined. Check sloping seats and height schedule before repeating.");
      }
      if(o.bridges&&master.bridgeLayers?.some(l=>l.primitives.length)){
        const deck=cadTransport(master.bridgeLayers,master.plate);
        const shapes=polygonEngine.union([...deck.road,...deck.footpath]);
        if(shapes.length){
          parts.push(sheet("Bridges",shapes,o.stock));
          warnings.push("Bridge outlines use tagged transport widths. Check span, end support and clearance.");
        }
      }
      const pins=o.pin>0?pilotPair(stack,master,o,mm):[];
      const pilotCuts=pins.map(([x,y])=>[canopyRing(x,y,o.pin/(2*mm),48)]);
      if(pins.length){
        for(const s of stack.slice(0,2)){
          s.shape=fabMinus(s.shape,pilotCuts);
          s.paths=fabRings(s.shape).map(r=>({layer:"Cut",closed:true,points:r.map(point)}));
        }
        warnings.push("Two "+o.pin+" mm pilot holes in base and first ply only. Remove pins before placing the second ply. Confirm clearance.");
      }else if(o.pin>0)warnings.push("Pilot holes withheld. Check foundation, thickness, feature clearance and cover.");
      const split=fabBoundary(terrain),unique=uniqueStrokes();
      let outside=0,hidden=0,misaligned=0,loose=0,unsupported=0,smallMarks=0;
      const addMark=(s,a,b,layer)=>{
        const points=[point(a),point(b)];
        if(cadKey(points[0])===cadKey(points[1]))return;
        if(Math.hypot(...points[0].map((x,i)=>x-points[1][i]))<o.tolerance)smallMarks++;
        s.paths.push({layer,points,closed:false});
      };
      for(const l of master.layers){
        const building=l.kind==="building",isWater=l.kind==="water";
        if(building?o.buildings==="omit":isWater?!o.waterLine:!o.engrave)continue;
        const src=isWater?water.map(([points,...holes])=>({points,holes,type:"poly"})):l.primitives;
        for(const p of src){
          const rings=p.type==="line"?[[[p.x1,p.y1],[p.x2,p.y2]]]:p.points?cadFace(p):[];
          for(const r of rings){
            const ring=p.type==="poly"?repairSiteRing(r):r;
            for(let j=0;j<ring.length-(p.type==="poly"?0:1);j++){
              unique(ring[j],ring[(j+1)%ring.length],(a,b)=>split(a,b,(s,u,v)=>
                addMark(s,u,v,building&&o.buildings==="score"?"Score":"Engrave")));
            }
          }
        }
      }
      for(let i=0;i<stack.length;i++){
        const s=stack[i],under=stack[i-1];
        if(i){
          const excess=fabMinus(s.shape,under.shape);
          if(fabArea(i===2?fabMinus(excess,pilotCuts):excess)*mm*mm>1e-5)misaligned++;
        }
        if(s.shape.length>1)loose+=s.shape.length-1;
        if(o.registration&&i){
          // Mark the next outline on its support only. Exclude the existing
          // cut paths and keep all guides on an independent operation.
          const clip=fabBoundary([under]);
          for(const ring of fabRings(s.shape))ring.forEach((p,j)=>clip(p,ring[(j+1)%ring.length],(sheet,a,b)=>addMark(sheet,a,b,"Registration")));
        }
      }
      for(const part of inserts){
        const i=Math.round((part.z-datum)/interval);
        const support=i?terrain[i-1]:stack.find(s=>s.id==="Base_Plate");
        if(!support||fabArea(fabMinus(part.shape,support.shape))*mm*mm>1e-5)unsupported++;
      }
      if(misaligned)errors.push(misaligned+" layers extend beyond their support.");
      if(loose)warnings.push(loose+" additional loose terrain components. Register and bond individually.");
      if(unsupported)warnings.push(unsupported+" inserts without complete support.");
      if(smallMarks)warnings.push(smallMarks+" short engraving or guide segments. Inspect at material scale.");
      const checks=[];
      let totalArea=0,paths=0;
      for(const s of sheets){
        const check=checkCAD(s,o.tolerance);
        if(s.paths.some(p=>p.points.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>span/2+1e-5)))
          errors.push(s.id+" profile outside site frame");
        const area=cadRound(fabArea(s.shape)*mm*mm);
        const next=terrain[terrain.indexOf(s)+1];
        const passes=new Set();
        for(const path of s.paths){
          for(let j=0;j<path.points.length-(path.closed?0:1);j++){
            const key=cadEdge(path.points[j],path.points[(j+1)%path.points.length]);
            if(passes.has(key))errors.push(s.id+" repeated pass");
            passes.add(key);
          }
          if(path.layer==="Cut")continue;
          const [a,b]=path.points;
          for(const f of [.1,.5,.9]){
            const x=(a[0]+f*(b[0]-a[0]))/mm,y=-(a[1]+f*(b[1]-a[1]))/mm;
            if(!fabInside(s.shape,x,y)){outside++;break;}
            if(path.layer!=="Registration"&&next&&fabInside(next.shape,x,y)){hidden++;break;}
          }
        }
        checks.push({id:s.id,thicknessMm:s.thickness,levelM:s.z,components:s.shape.length,areaMm2:area,...check});
        totalArea+=area;paths+=s.paths.length;
        errors.push(...check.errors.map(v=>s.id+" "+v));
        warnings.push(...check.warnings.map(v=>s.id+" "+v.replace("smallProfiles","narrow profiles")));
      }
      if(outside||hidden)errors.push("Review engraving locations. Outside "+outside+", covered "+hidden);
      if(o.annotations)warnings.push("Assembly marks appear on the guide and layout only. Disable Assembly before machining.");
      const perSheet=Math.floor((o.width+4)/(span+4))*Math.floor((o.length+4)/(span+4));
      if(!perSheet)warnings.push("Model frame exceeds stock. Select larger stock or a smaller model before cutting.");
      const sizes=[...new Set(sheets.map(s=>s.thickness))];
      const material=sizes.map(t=>({thicknessMm:t,blanks:sheets.filter(s=>s.thickness===t).length,
        sheets:perSheet?Math.ceil(sheets.filter(s=>s.thickness===t).length/perSheet):null}));
      const report={version:"__AXO_VERSION__",units:"mm",scale:o.scale,pilotCentresMm:pins.map(point),spanM:master.span,modelMm:[span,span,cadRound(o.base+terrain.length*o.stock)],
        heightBasis:"Terrain including foundation. Separate building plies excluded.",settings:o,datumM:datum,intervalM:interval,
        terrainLayers:terrain.length,grid:state.terrain.gridSize,gridSpacingM:getMetersPerSlab()*100/(state.terrain.gridSize-1),
        rangeM:[mesh.min,mesh.max],recessPlies:depth,areaMm2:cadRound(totalArea),material,paths,loose,misaligned,unsupported,
        engravingSamplesOutside:outside,engravingSamplesHidden:hidden,smallMarks,checks,reference:master.reference,
        sourceCounts:master.sourceCounts,credits:master.credits,warnings:[...new Set(warnings)],errors:[...new Set(errors)],
        durationMs:Math.round(performance.now()-start)};
      return {sheets,terrain,stack,inserts,parts,report,schedule,span,o};
    }
