    // The same metric paths feed DWG and DXF. Only the serializer differs.
    function cadLayerName(name){
      const clean=String(name).replace(/[<>/\\":;?*|=,\x00-\x1f]/g,"_").trim().slice(0,100);
      return !clean||clean==="0"?"Geometry":clean;
    }

    function mergedFootprints(faces,strict=false){
      if(faces.length<2)return faces;
      try{
        const out=polygonParts(polygonEngine.union(faces.map(p=>[p.points,...(p.holes||[])])));
        if(out.length)return out;
      }catch{/* Some third party rings may be unsuitable for a boolean operation. */}
      if(strict)throw Error("Cannot safely merge these cut paths. Check the building outlines.");
      return faces;
    }

    function masterUnits(){
      const cfg=getExportScaleConfig();
      return cfg.factor===1000?cfg:{unitName:"meter",meterVal:1,factor:1,label:"1:1 m"};
    }
    function cadPlan(laser=false,master=masterSite()){
      const field=id=>document.getElementById(id),size=+field("laser-scale").value;
      const cfg=laser?{unitName:"millimeter",factor:1000/size}:masterUnits();
      const scale=getMetersPerSlab()*cfg.factor,plate=master.plate;
      const paths=[],layers=new Map(),edges=new Set();
      const key=p=>p.join(",");
      const append=(layer,points,closed=false)=>{
        if(!points?.length||!points.every(p=>p.every(Number.isFinite)))throw Error("Invalid geometry in "+layer);
        const clean=[];
        for(const [x,y] of points){
          const q=[+(x*scale).toFixed(6),+(-y*scale).toFixed(6)];
          if(!clean.length||key(q)!==key(clean.at(-1)))clean.push(q);
        }
        if(clean.length>2&&key(clean[0])===key(clean.at(-1))){clean.pop();closed=true;}
        if(clean.length<(closed?3:2))return;
        const emit=(points,closed)=>{if(points.length>=2)paths.push({layer,points,closed});};
        if(!laser){
          const id=layer+":"+clean.slice(0,closed?clean.length:-1).map((p,i)=>cadEdge(p,clean[(i+1)%clean.length])).sort().join(";");
          if(!edges.has(id)){layers.set(layer,7);emit(clean,closed);edges.add(id);}
          return;
        }
        // Never run a second pass along a shared edge, including opposite windings.
        let run=[],split=false;
        for(let i=0;i<clean.length-(closed?0:1);i++){
          const a=clean[i],b=clean[(i+1)%clean.length],id=[key(a),key(b)].sort().join("/");
          const onFrame=layer==="Engrave"&&state.siteClipShape!=="circle"&&[0,1].some(k=>a[k]===b[k]&&Math.abs(Math.abs(a[k])-48*scale)<1e-6);
          if(edges.has(id)||onFrame){emit(run,false);run=[];split=true;continue;}
          edges.add(id);if(!run.length)run.push(a);run.push(b);
        }
        if(closed&&!split)run.pop();
        emit(run,closed&&!split);
      };
      if(laser){
        layers.set("Cut",1);layers.set("Engrave",5);
        append("Cut",state.siteClipShape==="circle"?canopyRing(0,0,48,360):plate,true);
      }
      const visible=master.layers;
      if(!laser)for(const name of Object.values(cadKinds))layers.set(name,7);
      let edgeBuildings=0;
      for(const l of [...visible].sort((a,b)=>Number(b.kind==="building")-Number(a.kind==="building"))){
        const building=l.kind==="building",transport=l.kind==="road"||l.kind==="footpath";
        if(laser&&(building?field("laser-buildings").value==="omit":!field("laser-site").checked))continue;
        const name=laser?"Engrave":cadKinds[l.kind]||cadLayerName(l.name);
        let areas=l.primitives.filter(p=>p.type==="poly"&&p.points?.length>=3);
        if((laser&&!transport)||l.kind==="water")areas=mergedFootprints(areas,laser&&building);
        for(const p of areas){
          let target=name;
          if(laser&&building&&field("laser-buildings").value==="cut"){
            if(p.points.some(q=>projectToBoundary(q,plate).distance<1e-5||(state.siteClipShape==="circle"?Math.hypot(...q):Math.max(...q.map(Math.abs)))>=48-1e-6))edgeBuildings++;
            else target="Cut";
          }
          for(const ring of [p.points,...(p.holes||[])])append(target,ring,true);
        }
        if(!transport)for(const p of l.primitives){
          if(p.type==="polyline")append(name,p.points);
          if(p.type==="line")append(name,[[p.x1,p.y1],[p.x2,p.y2]]);
        }
      }
      if(field(laser?"laser-contours":"ex-contours").checked&&state.terrain.heightsM){
        for(const seg of cachedContours){
          const clipped=clipSegment(seg.x1,seg.y1,seg.x2,seg.y2,48,state.siteClipShape);
          if(clipped)append(laser?"Engrave":seg.major?"C-TOPO-CONT-MAJ":"C-TOPO-CONT-MIN",[clipped.slice(0,2),clipped.slice(2)]);
        }
      }
      return {paths,layers:[...layers],lines:[],faces:[],edgeBuildings,credits:master.credits,notes:master.notes,reference:master.reference,span:master.span,sourceCounts:master.sourceCounts,units:cfg.unitName==="meter"?6:4};
    }

    function planDXF(data){
      const out=[],w=(k,v)=>out.push(k,v);
      let id=256;
      const handle=()=>w(5,(id++).toString(16).toUpperCase());
      w(0,"SECTION");w(2,"HEADER");w(9,"$ACADVER");w(1,"AC1015");w(9,"$INSUNITS");w(70,data.units);
      drawingBounds(data).forEach((q,i)=>{
        w(9,i?"$EXTMAX":"$EXTMIN");w(10,q[0]);w(20,q[1]);w(30,q[2]);
      });
      for(const note of data.credits)w(999,note.replace(/[\r\n]/g," "));
      w(0,"ENDSEC");
      w(0,"SECTION");w(2,"TABLES");w(0,"TABLE");w(2,"LAYER");w(5,"2");w(100,"AcDbSymbolTable");w(70,data.layers.length);
      for(const [name,color,weight] of data.layers){
        w(0,"LAYER");handle();w(330,"2");w(100,"AcDbSymbolTableRecord");w(100,"AcDbLayerTableRecord");
        w(2,name);w(70,0);w(62,color);w(6,"CONTINUOUS");if(weight!=null)w(370,weight);
      }
      w(0,"ENDTAB");w(0,"ENDSEC");w(0,"SECTION");w(2,"ENTITIES");
      for(const {layer,points,closed} of data.paths){
        w(0,"LWPOLYLINE");handle();w(100,"AcDbEntity");w(8,layer);w(100,"AcDbPolyline");
        w(90,points.length);w(70,closed?1:0);
        for(const [x,y] of points){w(10,x);w(20,y);}
      }
      function primitive(type,layer,subclass,vertices){
        w(0,type);handle();w(100,"AcDbEntity");w(8,layer);w(100,subclass);
        vertices.forEach((p,i)=>p.forEach((v,k)=>w(10+10*k+i,v)));
      }
      for(const {points,layer} of data.faces)primitive("3DFACE",layer,"AcDbFace",[...points,points[2]]);
      for(const {a,b,layer} of data.lines)primitive("LINE",layer,"AcDbLine",[a,b]);
      w(0,"ENDSEC");w(0,"EOF");return out.join("\r\n")+"\r\n";
    }

    function cadModel(master=masterSite()){
      const {groups,lines,cfg}=buildUnified3DExportData(masterUnits(),master),layers=new Map(),faces=[];
      for(const g of groups){
        const layer=cadLayerName(g.cadLayer);
        layers.set(layer,7);
        for(const t of g.tris)faces.push({points:t.v,layer});
      }
      for(const line of lines){line.layer=cadLayerName(line.layer);layers.set(line.layer,7);}
      return {paths:[],layers:[...layers],faces,lines,credits:master.credits,notes:master.notes,reference:master.reference,span:master.span,sourceCounts:master.sourceCounts,units:cfg.unitName==="meter"?6:4};
    }

    // Some independent AC1015 readers skip large LWPOLYLINE records.
    // Split a drawing outline only, never a manufacturing cut. Shared end
    // points preserve each segment once, including the original closing edge.
    function dwgProfiles(data){
      if(!document.getElementById("dwg-compat").checked)return data.paths;
      return data.paths.flatMap(p=>{
        if(p.points.length<=1800)return [p];
        if(p.layer==="Cut")throw Error("Long cut profile. Use closed DXF or SVG, or disable DWG compatibility.");
        const points=p.closed?[...p.points,p.points[0]]:p.points;
        const parts=[];
        for(let i=0;i<points.length-1;i+=1799)
          parts.push({...p,closed:false,points:points.slice(i,i+1800)});
        return parts;
      });
    }

    async function encodeDWG(data){
      const profiles=dwgProfiles(data);
      if(typeof DecompressionStream==="undefined")throw Error("DWG requires a modern browser. DXF is available.");
      const packed=Uint8Array.from(atob(DWG_WORKER),c=>c.charCodeAt(0));
      const js=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      const url=URL.createObjectURL(new Blob([js],{type:"text/javascript"}));
      let worker,timer;
      try{
        worker=new Worker(url);
        return await new Promise((resolve,reject)=>{
          timer=setTimeout(()=>reject(Error("DWG timed out. Try a smaller area or DXF.")),120000);
          worker.onerror=e=>reject(Error(e.message||"DWG worker unavailable. Try DXF."));
          worker.onmessage=({data:{error,bytes}})=>{
            if(error||!bytes||String.fromCharCode(...bytes.slice(0,6))!=="AC1015")reject(Error(error||"Invalid DWG"));
            else resolve(bytes);
          };
          worker.postMessage({paths:profiles,faces:data.faces,lines:data.lines,units:data.units,credits:data.credits,layers:data.layers,bounds:drawingBounds(data)});
        });
      }finally{clearTimeout(timer);worker?.terminate();URL.revokeObjectURL(url);}
    }

    async function exportCadFile(mode,format){
      try{
        const data=mode==="3d"?cadModel():cadPlan(mode==="laser");
        if(!data.paths.length&&!data.faces.length&&!data.lines.length)throw Error("No visible geometry");
        const check=checkCAD(data);
        if(check.errors.length)throw Error(check.errors.join(", "));
        document.getElementById("cad-report").textContent=[check.units,...check.warnings].join(" · ");
        if(format==="dwg"&&data.paths.some(p=>p.points.length>1800)){
          document.getElementById("cad-report").textContent+=document.getElementById("dwg-compat").checked?
            " · Long DWG outlines are connected chains. DXF keeps each ring closed.":" · Some readers skip large objects. Check long outlines.";
        }
        const stem=sanitizeFilenameBase()+"_"+mode+(mode==="laser"?"_1-"+document.getElementById("laser-scale").value:"");
        const file=stem+"."+format,body=format==="dwg"?await encodeDWG(data):planDXF(data);
        downloadBlob(body,file,"application/"+format);
        showToast(data.edgeBuildings?data.edgeBuildings+" edge footprints moved to Engrave":"Exported "+file);
      }catch(error){showToast("CAD export failed · "+error.message,true);}
    }

    // Build the exterior of connected flat masses one height interval at a
    // time. Only horizontal differences become caps at a shared level.
    function massSections(items){
      const index=makeSiteIndex(items),seen=new Set(),sections=[];
      for(const seed of items){
        if(seen.has(seed))continue;
        const cluster=[seed];seen.add(seed);
        for(const p of cluster){
          for(const q of index?.query(p.minX,p.minY,p.maxX,p.maxY)??items){
            if(seen.has(q)||q.minX>p.maxX||q.minY>p.maxY||q.maxX<p.minX||q.maxY<p.minY||q.bottom>p.top||q.top<p.bottom)continue;
            cluster.push(q);seen.add(q);
          }
        }
        const levels=[...new Set(cluster.flatMap(p=>[p.bottom,p.top]))].sort((a,b)=>a-b);
        const simple=()=>{for(const p of cluster)sections.push({...p,body:[p],base:[p],roof:[p]});};
        if(cluster.length===1||levels.length>64){simple();continue;}
        try{
          const bands=[];
          for(let i=1;i<levels.length;i++){
            const bottom=levels[i-1],top=levels[i];
            const active=cluster.filter(p=>p.bottom<top&&p.top>bottom);
            const shape=active.length?polygonEngine.union(active.map(p=>[p.points,...p.holes])):[];
            bands.push({bottom,top,shape});
          }
          const diff=(a,b)=>polygonParts(b?.length?polygonEngine.difference(a,b):a);
          const stack=bands.flatMap(({bottom,top,shape},i)=>shape.length?[{
            bottom,top,body:polygonParts(shape),base:diff(shape,bands[i-1]?.shape),roof:diff(shape,bands[i+1]?.shape)
          }]:[]);
          if(!stack.length||stack.some(b=>!b.body.length))simple();else sections.push(...stack);
        }catch{simple();}
      }
      return sections;
    }

    function capTriangles({points,holes=[]}){
      const coords=earTriangles.flatten([points,...holes]),flat=[points,...holes].flat();
      const idx=earTriangles(coords.vertices,coords.holes,2),out=[];
      for(let i=0;i<idx.length;i+=3)out.push([flat[idx[i]],flat[idx[i+1]],flat[idx[i+2]]]);
      return out;
    }

    // At a corner-only contact several buildings can share a vertical line.
    // Weld within connected shells, traversing only two-sided edges. Sharing
    // a coordinate alone does not make two buildings the same solid.
    function shellTopology(groups){
      const faces=groups.flatMap(g=>g.faces),parent=faces.map((_,i)=>i);
      const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
      const key=p=>p.map(x=>+x.toFixed(7)).join(",");
      const edges=new Map(),vertices=new Map();
      for(const f of faces)for(const v of f.v)vertices.set(key(v),v);
      const visit=(a,b,i)=>{
        const x=key(a),y=key(b),id=x<y?x+":"+y:y+":"+x;
        let list=edges.get(id);if(!list){list=[];edges.set(id,list);}
        list.push(i);
        return id;
      };
      const pairs=faces.map((f,i)=>f.v.map((a,j)=>visit(a,f.v[(j+1)%f.v.length],i)));
      // The union of a lower floor can have one long edge beneath several
      // shorter roof/wall edges. Split only unmatched edges at existing vertices.
      const ends=new Map();
      for(const [id,incidence] of edges)if(incidence.length===1)for(const k of id.split(":")){
        const p=vertices.get(k),z=+p[2].toFixed(7);
        if(!ends.has(z))ends.set(z,new Set());ends.get(z).add(p);
      }
      const topology=new Map();
      faces.forEach((f,i)=>{
        const ring=[];
        f.v.forEach((a,j)=>{
          ring.push(a);
          if(edges.get(pairs[i][j]).length!==1)return;
          const b=f.v[(j+1)%f.v.length];
          if(Math.abs(a[2]-b[2])>1e-7)return;
          const added=[],dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;
          for(const v of ends.get(+a[2].toFixed(7))||[]){
            if(v===a||v===b)continue;
            const t=((v[0]-a[0])*dx+(v[1]-a[1])*dy)/len2;
            if(t>1e-7&&t<1-1e-7&&Math.hypot(v[0]-a[0]-t*dx,v[1]-a[1]-t*dy)<1e-7)added.push({v,t});
          }
          if(added.length){
            added.sort((a,b)=>a.t-b.t);
            let from=a;
            for(const {v} of added){visit(from,v,i);ring.push(v);from=v;}
            visit(from,b,i);
          }
        });
        topology.set(f,{ring,component:i});
      });
      for(const indices of edges.values())if(indices.length===2)parent[root(indices[0])]=root(indices[1]);
      for(const value of topology.values())value.component=root(value.component);
      return topology;
    }
