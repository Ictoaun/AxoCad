    // Material arithmetic stays in the same local XY frame as the DEM until
    // the one conversion to millimetres. MultiPolygons include negative rings.
    function fabMinus(a,b){
      if(!a.length||!b.length)return a;
      try{return polygonEngine.difference(a,b);}catch{return subtractProfiles(a,b);}
    }
    function fabMeet(a,b){
      if(!a.length||!b.length)return [];
      try{return polygonEngine.intersection(a,b);}catch{return meetProfiles(a,b);}
    }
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
      const owners=stack.length<64?null:makeSiteIndex(stack.map((sheet,i)=>{
        let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
        for(const r of fabRings(sheet.shape))for(const [x,y] of r){
          minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
        }
        return {i,sheet,minX,minY,maxX,maxY};
      }));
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
          const nearby=owners?.query(...q,...q).sort((a,b)=>a.i-b.i);
          for(let j=(nearby||stack).length-1;j>=0;j--){
            const sheet=nearby?nearby[j].sheet:stack[j];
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

    function fabricate(settings={},master=masterSite(),progress=()=>{}){
      const start=performance.now(),o=activeFabricationOptions(settings);
      checkFabricationInput(o);
      const warnings=[...master.notes],errors=[],layers=fabOps.map((name,i)=>[name,o.colours[i],o.weights[i]||o.weight]);
      const plan=stackPlan(o,master,warnings,progress);
      const {mesh,datum,raw,rows,at,heights,interval}=plan;
      const mm=1000*getMetersPerSlab()/o.scale,span=cadRound(mm*96);
      const point=([x,y])=>[cadRound(x*mm),cadRound(-y*mm)];
      const materialLayers=(o.bridges||o.printDecks)&&master.ground?master.ground:master.layers;
      const faces=kind=>materialLayers.filter(l=>l.kind===kind).flatMap(l=>l.primitives.filter(p=>p.type==="poly"));
      const waterFaces=faces("water"),buildings=faces("building").filter(p=>!p.schematicWheel&&!(p.structuralParent&&p.minH>0)),plate=[[master.plate]];
      const water=fabMeet(waterFaces.map(cadFace),plate);
      const pocket=!["engrave","score","flush"].includes(o.treatment)&&water.length>0;
      if(!water.length&&!["engrave","score","flush"].includes(o.treatment))warnings.push("No visible water polygons for the recess.");
      if(waterFaces.some(p=>p.estimatedWidth||p.generalized||p.waterType==="satellite-classified water"))warnings.push("Water includes estimated or generalised boundaries.");
      const sheets=[],stack=[],terrain=[],inserts=[],parts=[],schedule=[],bridges=[];
      function sheet(id,shape,thickness,z=null,role="Terrain",bottom=0){
        const data={...plateSpec(o,id,role,thickness),shape,z,bottom:cadRound(bottom),paths:[],lines:[],faces:[],layers,units:4,credits:master.credits};
        if(role==="Terrain")data.thickness=thickness;
        for(const ring of fabRings(shape)){
          const points=ring.map(point);
          if(points.length<3)throw Error("Collapsed cut on "+id);
          data.paths.push({points,closed:true,layer:"Cut"});
        }
        sheets.push(data);return data;
      }
      const code=fabNumber;
      let foundation=0;
      if(o.base)for(let i=0;i<o.baseCount;i++){
        const s=sheet("Base_Plate"+(i?"_"+code(i):""),o.cutBase?fabMinus(plate,water):plate,o.base,null,"Foundation",foundation);
        stack.push(s);foundation+=s.thickness;
      }
      if(o.cutBase&&o.base)warnings.push("Structural base is explicitly cut through at water.");
      const spans=o.bridges?bridgeProfiles(master.bridgeLayers.filter(l=>o.actions[l.kind]!=="ignore"),master.plate):[];
      const deckShape=spans.map(s=>s.poly);
      const physical=Object.values(o.actions).some(k=>["raise","recess","cut","part","insert"].includes(k));
      const protectedLand=buildings.length&&physical&&o.buildings!=="omit"?fabMeet(buildings.map(cadFace),plate):[];
      const masks=[];
      if(physical){
        // One planar owner at a crossing. Unmodified roads still outrank a
        // green-space relief, and a bridge is handled as a separate deck.
        let available=fabMinus(fabMinus(plate,water),protectedLand);
        const order=["rail","footpath","road","hardscape","beach","green"];
        const last=order.findLast(k=>o.relief[k]||["cut","part"].includes(o.actions[k]));
        for(const k of order){
          const polys=faces(k).map(cadFace);
          const op=o.actions[k];
          if(polys.length&&(o.relief[k]||op==="cut"||op==="part")){
            const shape=fabMeet(polys,available);
            if(shape.length)masks.push([shape,o.relief[k]||0,k,op]);
          }
          if(k===last)break;
          if(op!=="ignore"&&polys.length)available=fabMinus(available,polys);
        }
        warnings.push("Offsets are physical dimensions. Inspect thin kerbs and separate islands.");
      }
      if(o.treatment==="cut"&&water.length)masks.push([water,0,"water","cut"]);
      for(const [mask,shift,key,op] of masks){
        if(op!=="cut")continue;
        const plies=[];
        for(let i=plan.padding;i<plan.gradeCount;i++){
          const face=fabMinus(fabMeet(mask,raw[i]),raw[i+1]||[]);
          if(face.length&&fabArea(face)>1e-9)plies.push(rows[i].thickness);
        }
        if(plies.length)plan.depths.push({key,requested:"one ply",min:-Math.max(...plies),max:-Math.min(...plies),minPlies:1,maxPlies:1});
      }
      let sockets=[];
      if(o.buildings==="cut"){
        const interior=buildings.filter(b=>b.points.every(q=>projectToBoundary(q,master.plate).distance>1e-5));
        if(interior.length<buildings.length)warnings.push("Edge buildings remain engraved to protect the outer cut.");
        sockets=fabMeet(interior.map(cadFace),plate);
      }
      // Each mask applies downwards from the local exposed elevation. The
      // shoreline itself stays mapped. Only the design shelves are offset.
      const depth=pocket?Math.max(...plan.depths.filter(x=>x.key==="water").map(x=>x.maxPlies),0):0;
      const bankCuts=[],bankEdges=[];
      const inset=o.treatment==="insert";
      const insertT=plateSpec(o,"Water_Insert","Insert",o.insertStock||o.stock).thickness;
      const upper=["above","both"].includes(o.bank),lower=["below","both"].includes(o.bank);
      if(pocket){
        warnings.push("Water depths and bank offsets are fabrication settings. No measured bathymetry.");
        if(!o.base||o.cutBase)warnings.push("Water openings may need a separate support.");
        if(o.treatment==="open")bankCuts.push([water,Infinity]);
        else if(o.treatment!=="cut"){
          bankCuts.push([water,o.depth]);
          const shelf=(delta,z)=>{
            let m=offsetProfile(water,delta/mm);
            m=fabMeet(m,plate);
            if(!m.length||m.length<water.length)warnings.push("Some narrow channels end within an offset. Inspect the profile.");
            if(m.length){bankCuts.push([m,z]);bankEdges.push(m);}
          };
          if(upper)for(let j=1;j<=o.upper;j++)shelf(o.upperWidth*j,o.depth*(o.upper-j+1)/(o.upper+1));
          if(o.bed&&lower)for(let j=1;j<=o.lower;j++)shelf(-o.lowerWidth*j,o.depth+o.bed*j/o.lower);
          else if(o.bed){
            if(inset&&o.mode==="flat"&&o.bed>insertT){
              const ledge=Math.max(o.tolerance*2,insertT);
              shelf(-ledge,o.depth+o.bed);
              warnings.push("A "+ledge+" mm internal bearing ledge supports the insert above the deeper bed.");
            }else bankCuts.push([water,o.depth+o.bed]);
          }
          if(lower&&!o.bed)warnings.push("Set a positive bed depth for submerged steps.");
          if(inset&&o.bed)warnings.push("Check insert bearing on the submerged shoulder. Opaque inserts hide lower shelves.");
          if(o.mode==="flat"&&inset)bankCuts.push([water,o.depth+insertT]);
          if(inset&&o.mode!=="flat")warnings.push("Terrain inserts occupy the lowest removed ply. The finished surface is one insert thickness above the pocket floor.");
        }
      }
      progress("Resolving relief and bank boundaries");
      for(let i=0;i<rows.length;i++){
        const row=rows[i],top=heights[i];
        let shape=raw[i];
        for(const [mask,shift,key,op] of masks){
          if(op==="part")continue;
          if(op==="cut"){
            // A single local through-cut follows the actual exposed ply,
            // independent of its thickness or the number of lower plies.
            shape=fabMinus(shape,fabMinus(mask,raw[i+1]||[]));
            continue;
          }
          const ref=at(top-shift);
          if(shift<0)shape=fabMinus(shape,fabMinus(mask,ref));
          else if(ref.length)shape=fabMeet([...shape,...fabMeet(mask,ref)],plate);
        }
        for(const [mask,d] of bankCuts)shape=fabMinus(shape,fabMinus(mask,at(top+d)));
        if(sockets.length)shape=fabMinus(shape,fabMinus(sockets,raw[i+1]||[]));
        if(masks.length||upper||lower||sockets.length){
          const clean=cleanCutProfile(shape,mm,warnings);
          if(Math.abs(fabArea(clean)-fabArea(shape))*mm**2>Math.max(.005,span**2*1e-6))errors.push(row.id+" boundary repair exceeds area tolerance.");
          shape=clean;
        }
        if(!shape.length){
          if(i<plan.gradeCount-1)errors.push(row.id+" has no remaining material. Inspect disconnected levels.");
          continue;
        }
        const s=sheet(row.id,shape,row.thickness,row.z,"Terrain",foundation+row.bottom);
        s.level=i;terrain.push(s);stack.push(s);
        if(!(i%8))progress("Resolving plate "+(i+1)+" / "+rows.length);
      }
      if(!terrain.length)throw Error("No terrain remains. Check water, datum and material thickness.");
      if(inset&&pocket){
        // Take the material opening immediately above each supporting level.
        // On flat sites a transparent pane can span the deeper inner shelves.
        let remaining=water;
        for(let i=terrain.length-1;i>=0&&(o.mode!=="flat"||remaining.length);i--){
          const s=terrain[i],under=terrain[i-1];
          if(o.mode==="flat"&&s.bottom+insertT>foundation+heights[plan.gradeCount-1]-o.depth+1e-6)continue;
          let piece;
          if(o.mode!=="flat"&&!o.bed&&!upper&&!masks.length){
            const max=at(heights[s.level]+o.depth);
            const min=s.level?at(heights[s.level-1]+o.depth):raw[0];
            piece=fabMeet(water,fabMinus(min,max));
          }else{
            piece=o.mode==="flat"?water:fabMinus(remaining,s.shape);
            if(under&&o.mode!=="flat")piece=fabMeet(piece,under.shape);
          }
          if(!piece.length)continue;
          const id="Water_Insert"+(inserts.length?"_"+code(inserts.length):"");
          const fit=o.inlayGap?offsetProfile(piece,-o.inlayGap/mm):piece;
          if(!fit.length||fit.length!==piece.length||fit.flat().length!==piece.flat().length){
            errors.push(id+" clearance changes the number of components or openings. Reduce clearance.");break;
          }
          const part=sheet(id,fit,insertT,s.z,"Insert",s.bottom);
          part.seat=under?.id||stack.filter(s=>s.role==="Foundation").at(-1)?.id;
          if(o.mode!=="flat"&&part.thickness>s.thickness+1e-6)warnings.push(id+" stands above its pocket ply.");
          inserts.push(part);remaining=fabMinus(remaining,piece);
          if(o.mode==="flat")break;
        }
        if(remaining.length&&fabArea(remaining)*mm*mm>.0001)warnings.push("Not all water could receive a supported insert.");
      }

      for(const [mask,shift,key,op] of masks){
        if(op!=="part"&&op!=="insert")continue;
        let remaining=mask,n=0;
        for(let i=stack.length-1;i>=0&&remaining.length;i--){
          const support=stack[i],face=fabMeet(remaining,support.shape);
          if(!face.length)continue;
          remaining=fabMinus(remaining,face);
          const profile=op==="insert"?offsetProfile(face,-o.inlayGap/mm):face;
          if(!profile.length||profile.length!==face.length||profile.flat().length!==face.flat().length){errors.push(key+" clearance removes or divides a component.");continue;}
          const id=key+"_"+(op==="insert"?"Inlay":"Part")+"_"+code(n++);
          const part=sheet(id,profile,op==="part"?o.partStock[key]:Math.abs(shift),support.z,"Insert",support.bottom+support.thickness);
          part.seat=support.id;part.feature=key;inserts.push(part);
          if(op==="insert"){
            const target=heights[plan.gradeCount-1]+foundation;
            if(o.mode==="flat"&&Math.abs(part.bottom+part.thickness-target)>1e-6)
              warnings.push(id+" top differs from grade by "+cadRound(part.bottom+part.thickness-target)+" mm. Check stock.");
          }
        }
        if(fabArea(remaining)*mm*mm>.0001)errors.push(key+" component has no supporting material. Add a base.");
      }
      const ctx={master,o,plate,water,buildings,deckShape,spans,stack,terrain,parts,bridges,schedule,sheet,errors,warnings,mm,point,span,foundation,progress};
      makeComponents(ctx);
      const pins=o.pin>0?pilotPair(stack,master,{...o,pin:o.pin+o.pinGap},mm):[];
      if(pins.length&&o.tile!=="off")warnings.push("Inspect pilot proximity to tile seams before cutting.");
      const pilotCuts=pins.map(([x,y])=>[canopyRing(x,y,(o.pin+o.pinGap)/(2*mm),48)]);
      if(pins.length){
        for(const s of stack.slice(0,2)){
          s.shape=fabMinus(s.shape,pilotCuts);
          s.paths=fabRings(s.shape).map(r=>({layer:"Cut",closed:true,points:r.map(point)}));
        }
        warnings.push("Two "+o.pin+" mm pilot holes in base and first ply only. Remove pins before placing the second ply. Confirm clearance.");
      }else if(o.pin>0)warnings.push("Pilot holes withheld. Check foundation, thickness, feature clearance and cover.");
      // Do not let an unrelated surface outline fall through a road,
      // socket or insert opening onto the bed below. An explicit floor
      // trace is a separate operation. Registration has its own policy.
      const obstacles=[...masks.map(([shape])=>({shape})),...inserts,...parts.filter(s=>!s.local)];
      if(pocket&&o.treatment!=="cut")obstacles.push({shape:water});
      if(o.printedSeats)obstacles.push({shape:buildings.map(cadFace),role:"Building"});
      if(o.printRails)obstacles.push({shape:faces("rail").map(cadFace)});
      if(o.printDecks)for(const {poly} of bridgeProfiles(master.bridgeLayers,master.plate))obstacles.push({shape:[poly]});
      if(sockets.length)obstacles.push({shape:sockets});
      const split=fabBoundary([...terrain,...obstacles]);
      // Intersect the source strokes with exposed stock, without engraving a
      // new building-shaped ring around every concealed patch of pavement.
      const housing=buildings.filter(p=>!(p.minH>0)&&!p.schematicWheel);
      const pavedSplit=o.buildings!=="omit"&&housing.length&&["engrave","score"].includes(o.actions.hardscape)
        ?fabBoundary([...terrain,...obstacles,...housing.map(p=>({shape:[cadFace(p)]}))]):split;
      const seats=parts.length||o.printedSeats?fabBoundary([...terrain,...obstacles.filter(p=>p.role!=="Building")]):split;
      const unique=uniqueStrokes();
      const floorOwner=fabBoundary([...stack,...inserts,...parts.filter(s=>!s.local)]);
      let withheld=0;
      let outside=0,hidden=0,misaligned=0,loose=0,unsupported=0,smallMarks=0;
      const drawn=new WeakMap();
      let duplicateMarks=0;
      const addMark=(s,a,b,layer,feature="guide",intent="surface")=>{
        if(!s.paths||intent==="surface"&&s.role!=="Terrain"){withheld++;return;}
        if(!drawn.has(s))drawn.set(s,new Set());
        if(layer==="Registration"?!s.register:!s.engrave)return;
        const points=[point(a),point(b)];
        if(cadKey(points[0])===cadKey(points[1]))return;
        const key=cadEdge(...points);
        if(drawn.get(s).has(key)){duplicateMarks++;return;}
        drawn.get(s).add(key);
        if(Math.hypot(...points[0].map((x,i)=>x-points[1][i]))<o.tolerance)smallMarks++;
        s.paths.push({layer,points,closed:false,feature,intent});
      };
      for(const l of materialLayers){
        const building=l.kind==="building",isWater=l.kind==="water";
        const op=o.actions[l.kind];
        if(!building&&!isWater&&op!=="score"&&op!=="engrave")continue;
        if(building&&o.buildings==="cut"&&sockets.length&&sockets.length===buildings.length)continue;
        const seat=building&&(o.printedSeats||["parts","blocks","stacked"].includes(o.buildings));
        if(building?o.buildings==="omit"||(!o.buildingGuide&&seat):isWater?!o.waterLine||o.treatment==="flush"||pocket:!o.engrave)continue;
        const src=isWater?water.map(([points,...holes])=>({points,holes,type:"poly"})):l.primitives;
        for(const p of src){
          const rings=p.type==="line"?[[[p.x1,p.y1],[p.x2,p.y2]]]:p.points?cadFace(p):[];
          for(const r of rings){
            const ring=p.type==="poly"?repairSiteRing(r):r;
            for(let j=0;j<ring.length-(p.type==="poly"?0:1);j++){
              unique(ring[j],ring[(j+1)%ring.length],(a,b)=>(seat?seats:l.kind==="hardscape"?pavedSplit:split)(a,b,(s,u,v)=>
                addMark(s,u,v,(building?o.buildings:isWater?o.treatment:op)==="score"?"Score":"Engrave",l.kind,seat?"seat":"surface")));
            }
          }
        }
      }
      // An inboard trace keeps a floor mark away from the upper cut edge.
      // Use the final assembled solids, never a fixed layer number.
      for(const [mask,shift,key,op] of [...masks,...(pocket&&o.treatment!=="cut"?[[water,-o.depth,"water",o.treatment]]:[]),...(sockets.length?[[sockets,0,"building","cut"]]:[])]){
        if(!o.floors[key]||!["cut","recess","open"].includes(op))continue;
        const ringSet=offsetProfile(mask,-Math.max(o.tolerance,o.kerf)/mm);
        if(!ringSet.length)warnings.push(key+" floor too narrow for a trace.");
        for(const ring of fabRings(ringSet))ring.forEach((a,j)=>floorOwner(a,ring[(j+1)%ring.length],(s,u,v)=>{
          if(!stack.includes(s))return;
          const q=[(u[0]+v[0])/2,(u[1]+v[1])/2];
          if(s.level!=null&&!fabInside(raw[s.level+1]||[],...q))return;
          unique(u,v,(a,b)=>addMark(s,a,b,"Engrave",key,"floor"));
        }));
      }
      const trace=(a,b)=>unique(a,b,(x,y)=>split(x,y,(s,u,v)=>addMark(s,u,v,"Engrave")));
      if(o.contours)for(const c of cachedContours)trace([c.x1,c.y1],[c.x2,c.y2]);
      if(o.bankLines)for(const m of bankEdges)for(const r of fabRings(m))r.forEach((a,j)=>trace(a,r[(j+1)%r.length]));
      progress("Checking support and engraving");
      for(let i=0;i<stack.length;i++){
        const s=stack[i],under=stack[i-1];
        if(i){
          const excess=fabMinus(s.shape,under.shape);
          const overhang=fabArea(i===2?fabMinus(excess,pilotCuts):excess)*mm*mm;
          if(overhang>1e-5){
            if(overhang<.001)warnings.push(s.id+" has a sub-0.001 mm² contact discrepancy.");
            else misaligned++;
          }
        }
        if(s.shape.length>1)loose+=s.shape.length-1;
        if(o.registration&&i){
          // Mark the next outline on its support only. Exclude the existing
          // cut paths and keep all guides on an independent operation.
          const clip=fabBoundary([under]);
          for(const ring of fabRings(s.shape))ring.forEach((p,j)=>clip(p,ring[(j+1)%ring.length],(sheet,a,b)=>addMark(sheet,a,b,"Registration","alignment","registration")));
        }
      }
      for(const part of inserts){
        const support=stack.find(s=>s.id===part.seat);
        const supported=support?fabArea(fabMeet(part.shape,support.shape)):0;
        part.bearing=cadRound(100*supported/fabArea(part.shape));
        if(!supported)errors.push(part.id+" has no bearing. Add a supporting foundation or change depth.");
        else if(part.bearing<99.999)unsupported++;
      }
      if(misaligned)errors.push(misaligned+" layers extend beyond their support.");
      if(loose)warnings.push(loose+" additional loose terrain components. Register and bond individually.");
      if(unsupported)warnings.push(unsupported+" partial insert bearings. Check clear spans before cutting.");
      if(smallMarks)warnings.push(smallMarks+" short engraving or guide segments. Inspect at material scale.");
      // A rounded endpoint on a nearly tangent cut can extend a microscopic
      // stroke across the boundary. Suppress only sub-tolerance fragments
      // which no longer belong wholly to this sheet. Validate every retained
      // path independently afterwards, including the long strokes.
      let microscopic=0;const pathsDiscarded=[];
      for(const s of stack)s.paths=s.paths.filter(path=>{
        if(!["Engrave","Score"].includes(path.layer)||path.intent==="seat")return true;
        const [a,b]=path.points.map(([x,y])=>[x/mm,-y/mm]);
        const len=Math.hypot(b[0]-a[0],b[1]-a[1])*mm;
        if(len>=Math.min(.005,o.tolerance))return true;
        let owned=0;
        floorOwner(a,b,(owner,u,v)=>{if(owner===s)owned+=Math.hypot(u[0]-v[0],u[1]-v[1])*mm;});
        if(len-owned<.000001)return true;
        microscopic++;pathsDiscarded.push({id:s.id,feature:path.feature,lengthMm:len});
        return false;
      });
      if(microscopic)warnings.push(microscopic+" ambiguous marks shorter than 0.005 mm excluded at a material boundary. See ownership log.");
      const checks=[];
      let totalArea=0,paths=0;
      for(const s of sheets){
        const check=checkCAD(s,o.tolerance);
        if(!s.local&&s.paths.some(p=>p.points.some(([x,y])=>Math.max(Math.abs(x),Math.abs(y))>span/2+1e-5)))
          errors.push(s.id+" profile outside site frame");
        const area=cadRound(fabArea(s.shape)*mm*mm);
        const next=stack.includes(s)?stack[stack.indexOf(s)+1]:null;
        const passes=new Set();
        const reject=new Set();
        for(const path of s.paths){
          for(let j=0;j<path.points.length-(path.closed?0:1);j++){
            const key=cadEdge(path.points[j],path.points[(j+1)%path.points.length]);
            if(passes.has(key)){if(!path.closed)reject.add(path);else errors.push(s.id+" repeated pass");}
            passes.add(key);
          }
          if(path.layer==="Cut")continue;
          const [a,b]=path.points;
          for(const f of [.1,.5,.9]){
            const x=(a[0]+f*(b[0]-a[0]))/mm,y=-(a[1]+f*(b[1]-a[1]))/mm;
            if(!fabInside(s.shape,x,y)){
              if(!path.closed&&fabRings(s.shape).some(r=>projectToBoundary([x,y],r).distance*mm<.00001))reject.add(path);
              else outside++;
              break;
            }
            if(path.layer!=="Registration"&&next&&fabInside(next.shape,x,y)){
              if(fabRings(next.shape).some(r=>projectToBoundary([x,y],r).distance*mm<.00001))reject.add(path);
              else hidden++;
              break;
            }
          }
        }
        if(reject.size){s.paths=s.paths.filter(p=>!reject.has(p));duplicateMarks+=reject.size;}
        checks.push({id:s.id,thicknessMm:s.thickness,levelM:s.z,components:s.shape.length,areaMm2:area,...check});
        totalArea+=area;paths+=s.paths.length;
        errors.push(...check.errors.map(v=>s.id+" "+v));
        warnings.push(...check.warnings.map(v=>s.id+" "+v.replace("smallProfiles","narrow profiles")));
      }
      if(duplicateMarks)warnings.push(duplicateMarks+" duplicate or cut-coincident marks excluded at tool precision.");
      if(outside||hidden)errors.push("Review engraving locations. Outside "+outside+", covered "+hidden);
      if(o.annotations)warnings.push("Assembly marks appear on the guide and layout only. Disable Assembly before machining.");
      // Re-split the rounded toolpaths at every final solid boundary.
      // A short hidden interval can fall between all three legacy samples.
      let concealed=0,unowned=0;
      const inspect=floorOwner;
      for(const s of stack)for(const path of s.paths){
        if(!["Engrave","Score"].includes(path.layer))continue;
        const [a,b]=path.points.map(([x,y])=>[x/mm,-y/mm]);
        let verified=0;
        (path.intent==="seat"?seats:inspect)(a,b,(owner,u,v)=>{
          const length=Math.hypot(u[0]-v[0],u[1]-v[1])*mm;
          if(s!==owner&&length>.00001)concealed++;
          verified+=length;
        });
        if(Math.hypot(a[0]-b[0],a[1]-b[1])*mm-verified>.0001)unowned++;
      }
      if(concealed||unowned)errors.push("Surface ownership failed. Concealed "+concealed+", unassigned "+unowned+".");
      const height=Math.max(...stack.map(s=>s.bottom+s.thickness));
      const report={version:"__AXO_VERSION__",units:"mm",scale:o.scale,pilotCentresMm:pins.map(point),spanM:master.span,modelMm:[span,span,cadRound(height)],
        heightBasis:"Site stack including foundations, excluding separate components.",settings:o,datumM:datum,intervalM:interval,
        insertBearingPercent:inserts.map(p=>[p.id,p.bearing]),verticalFactors:plan.factors,depths:plan.depths,cachedSections:plan.hits,padding:plan.padding,
        terrainLayers:terrain.length,grid:o.mode==="flat"?0:state.terrain.gridSize,gridSpacingM:getMetersPerSlab()*100/(state.terrain.gridSize-1),
        rangeM:[mesh.min,mesh.max],recessPlies:depth,areaMm2:cadRound(totalArea),material:[],paths,loose,misaligned,unsupported,
        engravingSamplesOutside:outside,engravingSamplesHidden:hidden,smallMarks,checks,reference:master.reference,
        ownership:{concealed,unowned,withheld,pathsDiscarded},sourceCounts:master.sourceCounts,credits:master.credits,warnings,errors};
      const shoreline=mapProfile(water,point);
      const job={sheets,terrain,stack,inserts,parts,bridges,report,schedule,span,o,mm,shoreline};
      job.seamBoxes=o.avoidSeams?[...buildings.map(p=>p.points),...deckShape.map(p=>p[0])].map(r=>faceBounds({points:r.map(point)})):[];
      splitLaminations(job);
      prepareStock(job,progress);
      report.operations=job.sheets.map(s=>({id:s.id,role:s.role,bottom:s.bottom,top:cadRound(s.bottom+s.thickness),
        paths:Object.fromEntries(fabOps.map(op=>[op,s.paths.filter(p=>p.layer===op).length])),
        features:[...new Set(s.paths.map(p=>p.feature).filter(Boolean))]}));
      report.warnings=[...new Set(warnings)];report.errors=[...new Set(errors)];
      report.durationMs=Math.round(performance.now()-start);
      return job;
    }
    /*fab-end*/
