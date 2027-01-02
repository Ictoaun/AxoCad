    /*print-start*/
    const printDefaults={method:"print",scale:1250,ground:"flat",foundation:3,width:220,length:220,height:250,
      rows:1,cols:1,keys:false,clearance:.15,minimum:.8,spacing:3,water:"recess",depth:1,
      buildings:"integrated",tracks:"omit",trackHeight:.8,railStock:"PLA",bridges:true,deck:1,terrainStock:"PLA",buildingStock:"PLA",waterStock:"Clear",bridgeStock:"PLA",parts:{}};

    // A shared XY/Z vertex map closes the exact clipped terrain on a level
    // underside. The directed boundary of the top supplies the skirt.
    function printTerrain(lib,field,xy,z){
      const values=[],faces=[],vertices=new Map(),rim=new Map();
      function index(p){
        if(vertices.has(p))return vertices.get(p);
        const id=values.length/3,[x,y]=xy(p);
        values.push(x,y,z(p[2]),x,y,0);vertices.set(p,id);return id;
      }
      for(const triangle of field.triangles){
        const [a,b,c]=(signedPolyArea(triangle)>0?[...triangle].reverse():triangle).map(index);
        faces.push(a,b,c,c+1,b+1,a+1);
        for(const [i,j] of [[a,b],[b,c],[c,a]]){
          const k=i<j?i+":"+j:j+":"+i;
          if(!rim.delete(k))rim.set(k,[i,j]);
        }
      }
      for(const [a,b] of rim.values())faces.push(b,a,a+1,b,a+1,b+1);
      const input=new lib.Mesh({numProp:3,vertProperties:new Float32Array(values),triVerts:new Uint32Array(faces)});
      const result=new lib.Manifold(input);
      if(result.status()!=="NoError")throw Error("Terrain cannot form a closed surface. Check the DEM and boundary.");
      return result;
    }

    // STL has no shared vertex table. Repeat the edge check after the
    // exact same translation and Float32 rounding used in the file writer.
    function printContacts(v,f,lo){
      const key=new Map(),indices=[],counts=new Map(),contacts=[];
      for(let i=0;i<v.length;i+=3){
        const k=[0,1,2].map(d=>Math.fround(v[i+d]-lo[d])).join(",");
        if(!key.has(k))key.set(k,i/3);
        indices.push(key.get(k));
      }
      if(key.size===indices.length)return {welded:0,contacts};
      for(let i=0;i<f.length;i+=3)for(let j=0;j<3;j++){
        const a=indices[f[i+j]],b=indices[f[i+(j+1)%3]],k=Math.min(a,b)*indices.length+Math.max(a,b);
        counts.set(k,(counts.get(k)||0)+1);
      }
      for(const [k,n] of counts)if(n!==2){
        const a=Math.floor(k/indices.length)*3,b=k%indices.length*3;
        contacts.push([v.slice(a,a+3),v.slice(b,b+3)]);
      }
      return {welded:indices.length-key.size,contacts};
    }

    function printAudit(solid,id,role,material,info={}){
      if(solid.status()!=="NoError"||solid.isEmpty())throw Error(id+" · invalid solid ("+solid.status()+")");
      const {triVerts:f,vertProperties:v,numProp}=solid.getMesh();
      if(numProp!==3||!v.every(Number.isFinite))throw Error(id+" · invalid vertices");
      const n=v.length/3,edges=new Map(),normals=new Float32Array(f.length);
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<v.length;i++){const k=i%3;lo[k]=Math.min(lo[k],v[i]);hi[k]=Math.max(hi[k],v[i]);}
      let degenerate=0,volume=0,shortest=Infinity;
      for(let i=0;i<f.length;i+=3){
        const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
        const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
        const X=v[c]-v[a],Y=v[c+1]-v[a+1],Z=v[c+2]-v[a+2];
        const nx=y*Z-z*Y,ny=z*X-x*Z,nz=x*Y-y*X,len=Math.hypot(nx,ny,nz);
        if(!(len>1e-10)){degenerate++;continue;}
        normals[i]=nx/len;normals[i+1]=ny/len;normals[i+2]=nz/len;
        volume+=(nx*(v[a]-lo[0])+ny*(v[a+1]-lo[1])+nz*(v[a+2]-lo[2]))/6;
        for(let j=0;j<3;j++){
          const u=f[i+j],w=f[i+(j+1)%3],key=Math.min(u,w)*n+Math.max(u,w);
          const rec=edges.get(key)||[0,0];rec[0]++;rec[1]+=u<w?1:-1;edges.set(key,rec);
          shortest=Math.min(shortest,Math.hypot(v[3*u]-v[3*w],v[3*u+1]-v[3*w+1],v[3*u+2]-v[3*w+2]));
        }
      }
      let open=0,nonManifold=0,winding=0;
      for(const [count,sum] of edges.values()){if(count===1)open++;if(count>2)nonManifold++;if(sum)winding++;}
      const {welded,contacts}=printContacts(v,f,lo);
      const checks={weldedVertices:welded,weldedEdgeErrors:contacts.length,triangles:f.length/3,vertices:n,open,nonManifold,winding,degenerate,volumeMm3:volume,shortestEdgeMm:shortest};
      if(welded||open||nonManifold||winding||degenerate||!(volume>0))throw Error(id+" failed mesh checks · "+JSON.stringify(checks));
      return {id,role,material,v,f,normals,lo,hi,size:hi.map((x,i)=>x-lo[i]),checks,...info};
    }

    function printPack(parts,o){
      const beds=[],errors=[],warnings=[];
      const sorted=parts.slice().sort((a,b)=>b.size[1]-a.size[1]||b.size[0]-a.size[0]);
      const gap=o.spacing;
      for(const p of sorted){
        const [w,h,d]=p.size;
        p.bed=null;p.shift=null;
        if(w+gap*2>o.width+.0001||h+gap*2>o.length+.0001||d>o.height+.0001){
          errors.push(p.id+" exceeds the build volume or margins.");continue;
        }
        let bed=beds.find(t=>t.material===p.material&&t.x+w+gap<=o.width+.0001&&t.y+h+gap<=o.length+.0001);
        if(!bed){
          bed=beds.find(t=>t.material===p.material&&t.next+h+gap<=o.length+.0001);
          if(bed){bed.x=gap;bed.y=bed.next;}
        }
        if(!bed){bed={id:beds.length+1,items:[],material:p.material,x:gap,y:gap,next:gap};beds.push(bed);}
        p.bed=bed.id;p.shift=[bed.x-p.lo[0],bed.y-p.lo[1],-p.lo[2]];
        bed.items.push(p.id);bed.x+=w+gap;bed.next=Math.max(bed.next,bed.y+h+gap);
      }
      if(parts.some(p=>p.size.some(s=>s<o.minimum)))warnings.push("A component dimension falls below the minimum feature setting.");
      return {beds,errors,warnings};
    }

    function printModel(lib,settings,laser,m,progress){
      const o={...printDefaults,...settings},hybrid=o.method==="hybrid";
      if(hybrid)Object.assign(o,{scale:laser.scale,rows:1,cols:1,foundation:printDefaults.foundation,water:"off",depth:0,keys:false,ground:"flat"});
      if(o.tracks==="omit")o.trackHeight=printDefaults.trackHeight;
      if(!["integrated","separate","omit"].includes(o.tracks))throw Error("Choose a railway treatment.");
      if(hybrid&&o.tracks==="integrated")o.tracks="separate";
      if(!o.bridges)o.deck=printDefaults.deck;
      if(o.water==="off")o.depth=0;
      if(!["print","hybrid"].includes(o.method)||!["flat","dem"].includes(o.ground)||!["recess","insert","off"].includes(o.water)||
        !["separate","integrated","omit"].includes(o.buildings))throw Error("Invalid print configuration.");
      // Validate only materials used by real parts. Inactive controls must
      // never prevent an otherwise valid manufacturing package.
      if(!o.keys&&o.water!=="insert")o.clearance=0;
      for(const k of ["scale","width","length","height","minimum","deck","foundation","trackHeight"])
        if(!(Number.isFinite(o[k])&&o[k]>0))throw Error("Enter positive "+k+" in print settings.");
      for(const k of ["depth","spacing","clearance"])if(!Number.isFinite(o[k])||o[k]<0)throw Error("Check "+k);
      if(![o.rows,o.cols].every(x=>Number.isInteger(x)&&x>0&&x<=32))throw Error("Use 1 to 32 rows and columns.");
      if(!hybrid&&o.water!=="off"&&(!(o.depth>0)||o.foundation<=o.depth))throw Error("Water drop must be positive and leave a solid foundation.");
      if(o.keys&&o.rows*o.cols>1&&o.clearance>=Math.min(4,m.span*1000/o.scale/Math.max(o.rows,o.cols)/8))throw Error("Reduce key clearance or use fewer tiles.");
      const {Manifold:M,CrossSection:C}=lib;
      const start=performance.now(),parts=[],solids=[],warnings=[...m.notes],errors=[],source=m.sourceCounts;
      const span=m.span*1000/o.scale,mm=span/96,xy=([x,y])=>[x*mm,-y*mm],half=span/2;
      const profile=poly=>new C(poly.map(r=>r.map(xy)),"EvenOdd");
      const mapped=kind=>m.layers.filter(l=>l.kind===kind).flatMap(l=>l.primitives.filter(p=>p.type==="poly"));
      const buildings=mapped("building").filter(p=>!p.schematicWheel),plate=profile([m.plate]);
      let precisionRebuilds=0,contactReliefs=0,microVoids=0,tooThin=0,loose=0,checkedPairs=0,skipped=0,hybridJob=null;
      const out=(solid,id,role,extra={})=>{
        if(solid.status()!=="NoError")throw Error(id+" · "+solid.status());
        // Resolve only coincident vertical knife edges on a printed site.
        // Stop above the foundation. This never edits source or laser contours.
        if(role==="terrain"||role==="water"){
          const mesh=solid.getMesh(),lo=solid.boundingBox().min;
          const {contacts}=printContacts(mesh.vertProperties,mesh.triVerts,lo);
          const relief=[];
          for(const [a,b] of contacts){
            if(a[0]!==b[0]||a[1]!==b[1])continue;
            const bottom=Math.min(a[2],b[2]);
            if(role==="terrain"&&bottom<=.01)continue;
            relief.push(M.cube([.01,.01,Math.abs(a[2]-b[2])+.02]).translate([a[0]-.005,a[1]-.005,bottom-.01]));
          }
          if(relief.length){contactReliefs+=relief.length;solid=solid.subtract(M.union(relief));}
        }
        // Numerical voids can occur along coincident DEM cuts. Only
        // discard disconnected numerical fragments below 0.00001 cubic mm.
        const shells=(deferRim?solid:solid.simplify(.0001)).decompose();
        const pieces=shells.filter(p=>{
          const volume=p.volume();
          if(shells.length>1&&Math.abs(volume)<.00001){microVoids++;return false;}
          return true;
        });
        if(!pieces.length)throw Error(id+" is below mesh resolution.");
        if(pieces.length>1)loose+=pieces.length-1;
        for(const [index,part] of pieces.entries()){
          const name=pieces.length===1?id:id+"_"+fabNumber(index);
          const material=o.parts?.[name]?.material||o[role+"Stock"];
          let body=part,record;
          try{record=printAudit(body,name,role,material,extra);}
          catch(error){
            // A rim/DEM intersection can collapse to a single Float32 point.
            // Rebuild only incident edges under 50 nanometres. Recheck the
            // repaired body including collisions, just like any other part.
            if(!deferRim||!["terrain","water"].includes(role))throw error;
            const {vertProperties:v,triVerts:f}=part.getMesh();
            let changed=false;
            for(let i=0;i<f.length;i++){
              const a=f[i]*3,b=f[i%3===2?i-2:i+1]*3;
              if(Math.hypot(v[a]-v[b],v[a+1]-v[b+1],v[a+2]-v[b+2])<.00005){
                v.set(v.slice(a,a+3),b);changed=true;
              }
            }
            if(!changed)throw error;
            body=new M(new lib.Mesh({numProp:3,vertProperties:v,triVerts:f}));
            if(body.status()!=="NoError"||body.decompose().length!==1||
               Math.abs(body.volume()-part.volume())>Math.max(.00001,part.volume()*.000001))throw error;
            record=printAudit(body,name,role,material,extra);
            precisionRebuilds++;
          }
          solids.push(body);parts.push(record);
        }
      };
      const dem=!hybrid&&o.ground==="dem"?siteTerrainMesh(m.plate):null;
      const z=h=>o.foundation+(dem?(h-dem.min)*1000/o.scale:0);
      // Cut a curved rim only once, after the recess. Extend the DEM
      // temporarily to the enclosing square so the relief and the water
      // mask do not create coincident sidewalls on an already cut edge.
      const deferRim=!!dem&&m.plate.length>4&&o.water!=="off"&&mapped("water").length>0;
      let terrain,waterShape,insert;
      const integrated=[],baseHeight=dem?z(dem.max):o.foundation;
      if(hybrid){
        progress("Checking laser seats and stock");
        const actions={...laser.actions};
        if(o.tracks!=="omit")actions.rail="ignore";
        hybridJob=fabricate({...laser,actions,buildings:o.buildings==="omit"?"omit":"engrave",
          printedSeats:o.buildings!=="omit",printDecks:o.bridges,printRails:o.tracks!=="omit",bridges:laser.bridges&&!o.bridges},m,progress);
        if(hybridJob.report.errors.length)throw Error(hybridJob.report.errors[0]);
        if(!hybridJob.report.packing.complete)errors.push("Laser sheets incomplete. Increase stock or tile the site.");
        warnings.push(...hybridJob.report.warnings);
      }else{
        progress("Closing the terrain foundation");
        if(deferRim){
          const field=siteTerrainMesh(buildClipPolygon(48,"square"));
          // The sacrificial area may descend below the site's own datum.
          const pad=Math.max(0,(dem.min-field.min)*1000/o.scale);
          terrain=printTerrain(lib,field,xy,h=>z(h)+pad).translate([0,0,-pad]);
        }else terrain=dem?printTerrain(lib,dem,xy,z):plate.extrude(o.foundation);
        const water=mapped("water").map(p=>profile(cadFace(p)));
        if(o.water!=="off"&&water.length){
          waterShape=C.union(water).intersect(plate);
          const mask=waterShape.extrude(baseHeight+1);
          const lowered=terrain.translate([0,0,-o.depth]);
          if(o.water==="insert"){
            const inset=waterShape.offset(-o.clearance,"Round");
            if(inset.isEmpty())throw Error("Water insert vanished at this clearance.");
            const fit=dem?Math.min(.001,o.clearance,o.depth/100):0;
            insert=terrain.intersect(inset.extrude(baseHeight+1)).subtract(fit?lowered.translate([0,0,fit]):lowered);
            if(fit)warnings.push("Insert underside clearance "+fit+" mm. Top elevation unchanged.");
            if(dem)warnings.push("Terrain-following inserts may require support or reorientation.");
          }
          terrain=terrain.subtract(mask.subtract(lowered));
          warnings.push("Water depth is a fabrication choice. Check islands and exposed banks.");
        }
        if(deferRim)terrain=terrain.intersect(plate.extrude(baseHeight+1));
        const floor=o.foundation-(waterShape?o.depth:0);
        if(floor<o.minimum)warnings.push("Minimum foundation below the recess is thinner than the feature setting.");
      }
      const seats=hybrid?[...hybridJob.stack,...hybridJob.inserts].sort((a,b)=>b.bottom+b.thickness-a.bottom-a.thickness):[];
      const seat=(poly)=>{
        if(!hybrid&&!dem)return [o.foundation,o.foundation];
        let min=Infinity,max=-Infinity;
        if(hybrid){
          // A crest, pocket or an insert can lie entirely between vertices.
          // Intersect the footprint with the actual assembly, top down.
          let remaining=[poly];
          for(const sheet of seats){
            const contact=fabMeet(remaining,sheet.shape);
            if(!contact.length||fabArea(contact)*mm*mm<.000001)continue;
            const level=sheet.bottom+sheet.thickness;
            max=Math.max(max,level);min=Math.min(min,level);
            remaining=fabMinus(remaining,sheet.shape);
            if(!remaining.length)break;
          }
          if(!Number.isFinite(max))throw Error("No support below this printed part. Check laser openings and the foundation.");
          if(fabArea(remaining)*mm*mm>.001)min=0;
          return [min,max];
        }
        const sample=([x,y])=>{
          const h=z(sampleTerrainM(x,y));
          min=Math.min(min,h);max=Math.max(max,h);
        };
        for(const ring of poly)for(const q of ring)sample(q);
        if(dem)for(const chunk of clipPolyToTerrainGrid(poly[0],state.terrain.gridSize))for(const q of chunk)
          if(!poly.slice(1).some(h=>pointInPoly(...q,h)))sample(q);
        return [min,max];
      };
      progress("Forming building masses and bridge decks");
      if(o.buildings!=="omit"&&buildings.some(p=>p.buildingShape==="sphere"))warnings.push("Spherical parts use simplified extruded footprints in print models. Check clearances.");
      let stepped=0;
      if(o.buildings!=="omit")for(const [i,p] of buildings.entries()){
        const id="B"+String(i+1).padStart(4,"0"),poly=cadFace(p);
        if(!(p.h>0)){skipped++;continue;}
        const [low,high]=seat(poly),rise=(p.minH||0)*mm,target=p.h*mm;
        const outline=profile(poly).intersect(plate);
        if(outline.isEmpty()||!(target>rise)){skipped++;continue;}
        if(outline.offset(-o.minimum/2).isEmpty())tooThin++;
        const separate=hybrid||o.buildings==="separate"||rise>0||o.parts?.[id]?.separate;
        if(separate){
          if(high-low>.001||rise>0)stepped++;
          out(outline.extrude(target-rise).translate([0,0,high+rise]),id,"building",{sourceRef:p.sourceRef,seatRange:[low,high],heightBasis:p.heightBasis||(p.estimatedHeight?"estimated":"unspecified")});
        }else{
          const startZ=Math.max(.001,low-Math.min(.25,low/2));
          integrated.push(outline.extrude(high+target-startZ).translate([0,0,startZ]));
        }
      }
      if(stepped)warnings.push(stepped+" raised or uneven seats need supports, shims or a fit check.");
      if(skipped)errors.push(skipped+" buildings have missing heights or invalid footprints.");
      if(source.estimatedHeights&&o.buildings!=="omit")warnings.push(source.estimatedHeights+" heights are estimated. Buildings use level massing roofs.");
      if(tooThin)warnings.push(tooThin+" building profiles cannot contain a circle of the requested feature size.");
      if(o.tracks!=="omit"){
        progress("Resolving railway footprints and seats");
        const rails=m.ground.filter(l=>l.kind==="rail").flatMap(l=>l.primitives.map(cadFace));
        const holes=[...mapped("water"),...(o.buildings==="omit"?[]:buildings)].map(cadFace);
        const land=holes.length&&rails.length?fabMinus(rails,holes):rails;
        if(rails.length&&!land.length)warnings.push("No exposed on-land track profile. Check water, decks and buildings.");
        if(o.trackHeight<o.minimum)warnings.push("Rail relief is below the minimum feature setting.");
        let serial=0;
        const addTrack=(poly,h)=>{
          const outline=profile(poly);
          if(outline.offset(-o.minimum/2).isEmpty())warnings.push("A rail strip is narrower than the minimum feature setting.");
          let solid;
          if(hybrid)solid=outline.extrude(o.trackHeight).translate([0,0,h]);
          else{
            // The top skin follows the exact closed terrain, including DEM
            // triangle breaks. Leave a small internal union lap if integrated.
            const mask=outline.extrude(baseHeight+o.trackHeight+1);
            solid=terrain.translate([0,0,o.trackHeight]).intersect(mask);
            if(o.tracks==="integrated"){integrated.push(solid);return;}
            solid=solid.subtract(terrain);
          }
          out(solid,"Rail_"+fabNumber(serial++),"rail",{profileHeightMm:o.trackHeight});
        };
        if(hybrid){
          let remaining=land;
          for(const seat of [...hybridJob.stack].reverse()){
            if(!remaining.length)break;
            const on=fabMeet(remaining,seat.shape);
            for(const poly of on)addTrack(poly,seat.bottom+seat.thickness);
            remaining=fabMinus(remaining,seat.shape);
          }
          if(remaining.length&&fabArea(remaining)*mm*mm>.001)errors.push("Unsupported railway components. Check the laser openings.");
        }else for(const poly of land)addTrack(poly);
        if(rails.length)warnings.push("Rail relief is a model setting. Check elevated spans, thin strips and bearing faces.");
      }
      if(o.bridges&&m.bridgeLayers.some(l=>l.primitives.length)){
        const earlier=[];
        for(const [i,{poly,layer,grade}] of bridgeProfiles(m.bridgeLayers,m.plate).entries()){
          const [low,high]=seat(poly);
          let level=high;
          for(const a of earlier)if(a.grade<grade&&fabMeet([a.poly],[poly]).length)level=Math.max(level,a.top);
          // Seat a separate deck against its highest bearing. Raising its
          // underside by the relief would leave unsupported rail bridges.
          if(o.tracks!=="omit"&&layer.kind==="rail"&&Math.abs(o.deck-o.trackHeight)>.001)
            warnings.push("Rail and bridge tops use different thicknesses. Check the approach step.");
          out(profile(poly).extrude(o.deck).translate([0,0,level]),"Bridge_"+fabNumber(i),"bridge",{transport:layer.kind,seatRange:[low,high],grade});
          earlier.push({poly,grade,top:level+o.deck});
        }
        warnings.push("Tagged bridge decks are separate. Check bearings and supports.");
      }
      if(!hybrid){
        progress("Uniting solids and cutting tiles");
        if(integrated.length)terrain=M.union([terrain,...integrated]);
        if(terrain.status()!=="NoError")throw Error("Solid union failed. Check source contours.");
        if(o.rows*o.cols===1)out(terrain,"Site","terrain");
        else{
          const w=span/o.cols,h=span/o.rows,top=terrain.boundingBox().max[2]+1;
          const key=Math.min(4,w/8,h/8);
          if(o.keys&&key<o.minimum+o.clearance)throw Error("Tile too small for alignment keys.");
          const rect=(x,y,w,h)=>C.square([w,h]).translate([x,y]);
          for(let j=0;j<o.rows;j++)for(let i=0;i<o.cols;i++){
            const x=-half+i*w,y=-half+j*h;
            let region=rect(x,y,w,h);
            if(o.keys){
              const east=(u,gap)=>rect(u-key-gap,y+h/2-key-gap,2*key+2*gap,2*key+2*gap);
              const north=(v,gap)=>rect(x+w/2-key-gap,v-key-gap,2*key+2*gap,2*key+2*gap);
              if(i<o.cols-1)region=region.add(east(x+w,0));
              if(i)region=region.subtract(east(x,o.clearance));
              if(j<o.rows-1)region=region.add(north(y+h,0));
              if(j)region=region.subtract(north(y,o.clearance));
            }
            const part=terrain.intersect(region.extrude(top));
            if(!part.isEmpty())out(part,"Tile_R"+fabNumber(j)+"C"+fabNumber(i),"terrain");
            const piece=insert?.intersect(rect(x,y,w,h).extrude(top));
            if(piece&&!piece.isEmpty())out(piece,"Water_R"+fabNumber(j)+"C"+fabNumber(i),"water");
          }
          warnings.push("Tile seams can divide buildings. Dry fit the joint clearance before assembly.");
        }
        if(insert&&o.rows*o.cols===1)out(insert,"Water","water");
      }
      if(o.bridges&&!parts.some(p=>p.role==="bridge"))warnings.push("No printable tagged bridge spans in the selected layers.");
      if(!parts.length)throw Error("No printable components. Choose buildings or mapped bridge decks.");
      if(precisionRebuilds)warnings.push(precisionRebuilds+" rim meshes rebuilt at file precision and checked again.");
      if(contactReliefs)warnings.push(contactReliefs+" point contacts relieved locally by 0.01 mm for mesh separation.");
      if(microVoids)warnings.push(microVoids+" numerical fragments smaller than 0.00001 mm³ removed.");
      if(loose)warnings.push(loose+" extra disconnected shells separated into individual components.");
      progress("Checking dimensions, orientation and intersections");
      const ordered=parts.map((p,i)=>({p,i})).sort((a,b)=>a.p.lo[0]-b.p.lo[0]);
      let collisions=0;
      for(let i=0;i<ordered.length;i++){
        const a=ordered[i];
        for(let j=i+1;j<ordered.length;j++){
          const b=ordered[j];if(b.p.lo[0]>=a.p.hi[0]-1e-5)break;
          if([1,2].some(k=>Math.min(a.p.hi[k],b.p.hi[k])-Math.max(a.p.lo[k],b.p.lo[k])<=1e-5))continue;
          const meet=solids[a.i].intersect(solids[b.i]);checkedPairs++;
          if(meet.status()!=="NoError")errors.push("Unresolved intersection "+a.p.id+" / "+b.p.id);
          else if(meet.volume()>1e-5){if(collisions<6)errors.push("Overlap "+a.p.id+" / "+b.p.id);collisions++;}
          meet.delete();
        }
      }
      if(!hybrid){
        const site=parts.filter(p=>p.role==="terrain");
        for(const axis of [0,1]){
          const extent=Math.max(...site.map(p=>p.hi[axis]))-Math.min(...site.map(p=>p.lo[axis]));
          if(Math.abs(extent-span)>.002)errors.push("Site dimension exceeds 0.002 mm scale tolerance.");
        }
      }
      if(parts.some(p=>p.checks.shortestEdgeMm<o.minimum))warnings.push("Short mesh edges detected. Check local walls and fine features in your slicer.");
      if(parts.some(p=>typeof p.material!=="string"||!p.material.trim()||/[\x00-\x1F]/.test(p.material)))throw Error("Invalid material label.");
      const packed=printPack(parts,o);
      return {parts,beds:packed.beds,laser:hybridJob,report:{version:"__AXO_VERSION__",units:"mm",span,options:o,credits:m.credits,
        reference:m.reference,source,dem:dem?{minM:dem.min,maxM:dem.max,grid:state.terrain.gridSize}:null,
        errors:[...errors,...packed.errors],warnings:[...new Set([...warnings,...packed.warnings])],precisionRebuilds,contactReliefs,microVoids,loose,collisions,checkedPairs,
        integrated:integrated.length,elapsedMs:Math.round(performance.now()-start)}};
    }

    function printReport(j){
      return {...j.report,beds:j.beds,parts:j.parts.map(({v,f,normals,...meta})=>meta),
        laser:j.laser?{scale:j.laser.o.scale,sheets:j.laser.layouts.length,assembly:j.laser.report.physicalPlates}:null};
    }

    function printFile(p,format){
      // STL and OBJ individual files are grounded at the part's local origin.
      // The assembly manifest stores the exact inverse translation in mm.
      const {v,f,lo,normals}=p;
      if(format==="obj"){
        const lines=["# AxoCad | millimetres | Z up","o "+p.id];
        for(let i=0;i<v.length;i+=3)lines.push("v "+[0,1,2].map(k=>v[i+k]-lo[k]).join(" "));
        for(let i=0;i<f.length;i+=3)lines.push("f "+[0,1,2].map(k=>f[i+k]+1).join(" "));
        return AxoZip.strToU8(lines.join("\n")+"\n");
      }
      const data=new Uint8Array(84+50*f.length/3),view=new DataView(data.buffer);
      data.set(AxoZip.strToU8("AxoCad | millimetres | Z up"));view.setUint32(80,f.length/3,true);
      for(let i=0,k=84;i<f.length;i+=3,k+=50){
        for(let a=0;a<3;a++){
          view.setFloat32(k+4*a,normals[i+a],true);
          for(let b=0;b<3;b++)view.setFloat32(k+12+12*a+4*b,v[3*f[i+a]+b]-lo[b],true);
        }
      }
      return data;
    }

    function print3MF(parts,credits,bed=false){
      const xml='<?xml version="1.0" encoding="UTF-8"?>',bytes=AxoZip.strToU8,files={};
      files["[Content_Types].xml"]=bytes(xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
      files["_rels/.rels"]=bytes(xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
      const objects=[],items=[],materials=[...new Set(parts.map(p=>p.material))];
      for(const [i,p] of parts.entries()){
        const v=p.v,f=p.f,vertices=[],triangles=[];
        for(let k=0;k<v.length;k+=3)vertices.push('<vertex x="'+v[k]+'" y="'+v[k+1]+'" z="'+v[k+2]+'"/>');
        for(let k=0;k<f.length;k+=3)triangles.push('<triangle v1="'+f[k]+'" v2="'+f[k+1]+'" v3="'+f[k+2]+'"/>');
        objects.push('<object id="'+(i+2)+'" name="'+escapeXml(p.id)+'" type="model" pid="1" pindex="'+materials.indexOf(p.material)+'"><mesh><vertices>'+vertices.join("")+'</vertices><triangles>'+triangles.join("")+'</triangles></mesh></object>');
        items.push('<item objectid="'+(i+2)+'"'+(bed?' transform="1 0 0 0 1 0 0 0 1 '+p.shift.join(" ")+'"':'')+'/>');
      }
      const mat=materials.map((s,i)=>'<base name="'+escapeXml(s)+'" displaycolor="'+["#DFDACE","#7AB7D6","#AB9873","#BABFBC"][i%4]+'"/>').join("");
      files["3D/3dmodel.model"]=bytes(xml+'<model unit="millimeter" xml:lang="en-GB" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">AxoCad '+(bed?"build plate":"site assembly")+'</metadata><metadata name="Description">'+escapeXml(credits.join(" | "))+'</metadata><resources><basematerials id="1">'+mat+'</basematerials>'+objects.join("")+'</resources><build>'+items.join("")+'</build></model>');
      return AxoZip.zipSync(files,{level:4});
    }

    function printPackage(j){
      const files={},put=(name,s)=>{files[name]=AxoZip.strToU8(s);};
      const report=printReport(j);
      if(report.errors.length)throw Error("Resolve all print errors before exporting.");
      put("Assembly.json",JSON.stringify(report,null,2));
      put("Readme.txt",["AxoCad v__AXO_VERSION__ · scale 1:"+report.options.scale+" · all dimensions in mm.",
        "Use Beds/*.3mf in your slicer. Site.3mf shows assembly positions, not a packed plate.",
        "Individual STL and OBJ are alternatives. Add the lo vector in Assembly.json to restore each part to its site position.",
        "The site centre is (0,0). X east, Y north, Z up. Align any laser profiles at the same centre.",
        "Material names are labels only. Select the correct printer, material, orientation and supports in the slicer.",
        "Check wall thicknesses, disconnected islands, shrinkage, seams, strength and support contact. Test print first.",
        ...report.warnings,...report.credits].join("\n"));
      files["Site.3mf"]=print3MF(j.parts,report.credits);
      for(const b of j.beds)files["Beds/Bed_"+fabNumber(b.id-1)+".3mf"]=print3MF(j.parts.filter(p=>p.bed===b.id),report.credits,true);
      for(const p of j.parts)for(const ext of ["obj","stl"])files["Parts/"+p.id+"."+ext]=printFile(p,ext);
      if(j.laser)files["Laser.zip"]=fabPackage(j.laser,"Site");
      return AxoZip.zipSync(files,{level:4});
    }

    async function printMessage({data}){
      const progress=message=>self.postMessage({message});
      try{
        if(data.stock){
          const {key,material}=data.stock;
          if(!["railStock","terrainStock","buildingStock","bridgeStock","waterStock"].includes(key)||
            !material.trim()||/[\x00-\x1F]/.test(material))throw Error("Enter a material name.");
          const opts=job.report.options;
          opts[key]=material;
          for(const p of job.parts)if(key===p.role+"Stock"&&!opts.parts?.[p.id]?.material)p.material=material;
          job.beds=printPack(job.parts,opts).beds;
          self.postMessage({job:{beds:job.beds,report:printReport(job)}});return;
        }
        if(data.assign){
          const {id,material}=data.assign;
          const ids=new Set(Array.isArray(id)?id:[id]);
          const parts=job.parts.filter(p=>ids.has(p.id));
          if(!ids.size||parts.length!==ids.size||!material.trim()||/[\x00-\x1F]/.test(material))throw Error("Invalid part or material");
          for(const p of parts){
            p.material=material;job.report.options.parts[p.id]={...job.report.options.parts[p.id],material};
          }
          job.beds=printPack(job.parts,job.report.options).beds;
          // Neither geometry nor build limits change when reassigning a name.
          self.postMessage({job:{beds:job.beds,report:printReport(job)}});return;
        }
        if(data.format){
          if(!job)throw Error("Build the print model first.");
          const {format,id}=data;
          if(job.report.errors.length)throw Error("Resolve print errors.");
          const bytes=format==="zip"?printPackage(job):format==="3mf"?print3MF(job.parts,job.report.credits):
            printFile(job.parts.find(p=>p.id===id),format);
          self.postMessage({bytes},[bytes.buffer]);return;
        }
        state=data.site;cachedContours=state.contours;
        progress("Preparing printable solids");
        const [js,wasm]=data.library.map(s=>AxoZip.gunzipSync(Uint8Array.from(atob(s),v=>v.charCodeAt(0))));
        const url=URL.createObjectURL(new Blob([js],{type:"text/javascript"}));
        let lib;
        try{lib=await (await import(url)).default({wasmBinary:wasm,locateFile:()=>url});lib.setup();}
        finally{URL.revokeObjectURL(url);}
        master=masterSite();
        job=printModel(lib,data.options,data.laser,master,progress);
        const context=[];
        if(job.laser){
          // Preview each nominal laser component in its actual seat. Keep
          // these separate from the print job, bed packing and all encoders.
          const laser=job.laser;
          for(const s of laser.sheets){
            if(s.local||!s.shape.length)continue;
            const paths=s.shape.flatMap(poly=>poly.map(r=>r.map(([x,y])=>[x*laser.mm,-y*laser.mm])));
            const solid=new lib.CrossSection(paths,"EvenOdd").extrude(s.thickness).translate([0,0,s.bottom]);
            if(solid.status()!=="NoError"||solid.isEmpty())throw Error("Cannot show laser component "+s.id);
            const {vertProperties:v,triVerts:f}=solid.getMesh(),normals=new Float32Array(f.length);
            for(let i=0;i<f.length;i+=3){
              const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
              const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
              const X=v[c]-v[a],Y=v[c+1]-v[a+1],Z=v[c+2]-v[a+2];
              const n=[y*Z-z*Y,z*X-x*Z,x*Y-y*X],d=Math.hypot(...n)||1;
              normals.set(n.map(q=>q/d),i);
            }
            context.push({id:s.id,v,f,normals,lo:[0,0,s.bottom],rgb:s.colour.match(/../g)?.length===3?s.colour.slice(1).match(/../g).map(q=>parseInt(q,16)):[190,173,140]});
            solid.delete();
          }
        }
        self.postMessage({job:{context,parts:job.parts,beds:job.beds,report:printReport(job)}});
      }catch(e){self.postMessage({error:e.message||String(e)});}
    }
    /*print-end*/

    function printSession(){
      let worker,rejectActive;
      const close=()=>{
        worker?.terminate();worker=null;
        rejectActive?.(Error("Print cancelled"));rejectActive=null;
      };
      function send(message,progress){
        return new Promise((resolve,reject)=>{
          rejectActive=reject;
          worker.onmessage=({data})=>{
            if(data.message){progress(data.message);return;}
            rejectActive=null;
            if(data.error)reject(Error(data.error));else resolve(data.job||data.bytes);
          };
          worker.onerror=e=>{rejectActive=null;reject(Error(e.message||"Print engine unavailable."));close();};
          worker.postMessage(message);
        });
      }
      function run(options,laser=state.fabrication,progress=()=>{}){
        close();
        const src=workshopSource.split("/*print-"+"start*/")[1].split("/*print-"+"end*/")[0];
        const url=URL.createObjectURL(new Blob([workshopCode(),"\n",src,"\nself.onmessage=printMessage;"],{type:"text/javascript"}));
        try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
        const {siteRadiusM,siteClipShape,geoLat,geoLon,terrain,siteEvidence}=state;
        const site={siteRadiusM,siteClipShape,geoLat,geoLon,terrain,siteEvidence,
          layers:presentationLayers().filter(l=>l.visible),credits:sourceCredits(state.dataSources),contours:cachedContours};
        return send({options,site,laser,library:PRINT_LIBRARY},progress);
      }
      return {run,close,stock:(key,material)=>send({stock:{key,material}},()=>{}),assign:(id,material)=>send({assign:{id,material}},()=>{}),file:(format,id)=>send({format,id},()=>{})};
    }
