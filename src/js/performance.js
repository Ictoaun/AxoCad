    // Runtime caches belong to the renderer, never to a project or a download.
    const renderStats = {
      buildingsBuilt:0, buildingHits:0, clippedFeatures:0, terrainFaces:0,
      terrainReuses:0, terrainStride:1, workerJobs:0, workerFallbacks:0, gpuBatches:0
    };

    // Index conservative bounds. A query only narrows the candidates; the
    // original polygon / ray tests still decide every intersection.
    function makeSiteIndex(items,half=50) {
      if(items.length<64)return null;
      const n=Math.min(64,Math.ceil(Math.sqrt(items.length/4)));
      const cell=x=>Math.min(n-1,Math.max(0,Math.floor((x+half)*n/(2*half))));
      const bins=Array.from({length:n*n},()=>[]);
      const marks=new Uint32Array(items.length);
      let serial=0,maxTop=-Infinity;
      const all=[];
      for(let i=0;i<items.length;i++){
        const b=items[i];
        if(Number.isFinite(b.baseZ))maxTop=Math.max(maxTop,b.baseZ+b.h);
        const x0=cell(b.minX),x1=cell(b.maxX),y0=cell(b.minY),y1=cell(b.maxY);
        if((x1-x0+1)*(y1-y0+1)>64){all.push(i);continue;}
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)bins[y*n+x].push(i);
      }
      const result=[];
      return {maxTop, query(ax,ay,bx,by){
        const x0=cell(Math.min(ax,bx)),x1=cell(Math.max(ax,bx));
        const y0=cell(Math.min(ay,by)),y1=cell(Math.max(ay,by));
        // Scratch list consumed synchronously by one query at a time.
        result.length=0;
        if(++serial>=4294967295){marks.fill(0);serial=1;}
        for(const id of all)result.push(items[id]);
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          for(const id of bins[y*n+x])if(marks[id]!==serial){
            marks[id]=serial;result.push(items[id]);
          }
        }
        return result;
      }};
    }

    // Store exact coordinates once, packed by face. Heights, roof settings,
    // layer spacing and the source DEM can change independently of the camera.
    const buildingMeshes=new WeakMap();
    function buildingMesh(p,base,skirt,draped){
      const t=state.terrain, scale=state.heightScale||1;
      const dem=draped?t.heightsM:null,old=buildingMeshes.get(p);
      if(old&&old.base===base&&old.skirt===skirt&&old.dem===dem&&old.relief===t.reliefScale&&
        old.radius===state.siteRadiusM&&old.scale===scale&&old.roofs===state.showRoofs&&
        old.points===p.points&&old.holes===p.holes&&old.h===p.h&&old.minH===p.minH&&
        old.buildingShape===p.buildingShape&&old.roofShape===p.roofShape&&old.roofH===p.roofH&&old.roofDir===p.roofDir&&old.roofOrient===p.roofOrient){
        renderStats.buildingHits++;
        return old;
      }
      const ring=ensureCCW(p.points);
      let buffer,wallCount,openings;
      if(!draped&&!p.holes?.length&&!p.schematicWheel&&p.buildingShape!=="sphere"&&
          (!p.roofH||p.roofShape==="flat"||!state.showRoofs)){
        // Flat prisms do not require an oriented box or temporary face arrays.
        // Write the same CCW wall stream directly to the retained vertex buffer.
        const m=getMetersPerSlab(),height=Math.max(.03/m,p.h*scale);
        const lo=base+clamp((p.minH||0)*scale,0,height-.02/m),hi=base+height;
        wallCount=ring.length;
        buffer=new Float64Array(20*wallCount+5);
        let i=0;
        for(let j=0;j<wallCount;j++){
          const a=ring[j],b=ring[(j+1)%wallCount],x=a[0],y=a[1],u=b[0],v=b[1];
          const d=Math.hypot(u-x,v-y)||1;
          buffer[i++]=4;buffer[i++]=0;buffer[i++]=(v-y)/d;buffer[i++]=(x-u)/d;buffer[i++]=0;
          buffer[i++]=x;buffer[i++]=y;buffer[i++]=lo;
          buffer[i++]=u;buffer[i++]=v;buffer[i++]=lo;
          buffer[i++]=u;buffer[i++]=v;buffer[i++]=hi;
          buffer[i++]=x;buffer[i++]=y;buffer[i++]=hi;
        }
        buffer[i++]=wallCount;i+=3;buffer[i++]=1;
        for(const q of ring){buffer[i++]=q[0];buffer[i++]=q[1];buffer[i++]=hi;}
      }else{
        const faces=buildExtrudedFaces(p,base,scale,state.showRoofs,skirt);
        if(draped)conformBuildingWalls(faces.walls,p);
        wallCount=faces.walls.length;openings=faces.roofs[0]?.holes;
        const list=faces.walls.concat(faces.roofs);
        buffer=new Float64Array(list.reduce((n,f)=>n+5+3*f.pts3.length,0));
        let i=0;
        for(const f of list){
          buffer[i++]=f.pts3.length;
          buffer[i++]=(f.subtle?1:0)|(f.foundation?2:0);
          for(const value of f.n)buffer[i++]=value;
          for(const q of f.pts3){buffer[i++]=q[0];buffer[i++]=q[1];buffer[i++]=q[2];}
        }
      }
      const convex=!p.holes?.length&&!p.schematicWheel&&(!draped||p.minH>0)&&
        (!p.roofH||p.roofShape==="flat"||!state.showRoofs)&&ring.every(([x,y],i)=>{
          const [a,b]=ring[(i+1)%ring.length],[c,d]=ring[(i+2)%ring.length];
          return (a-x)*(d-y)-(b-y)*(c-x)>=0;
        });
      const smooth=!p.holes?.length&&ring.length>=10&&ring.every((q,i,r)=>{
        const a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length];
        return (q[0]-a[0])*(b[0]-q[0])+(q[1]-a[1])*(b[1]-q[1])>
          .72*Math.hypot(q[0]-a[0],q[1]-a[1])*Math.hypot(b[0]-q[0],b[1]-q[1]);
      });
      const mesh={convex,smooth,openings,base,skirt,dem,relief:t.reliefScale,radius:state.siteRadiusM,scale,
        roofs:state.showRoofs,points:p.points,holes:p.holes,h:p.h,minH:p.minH,buildingShape:p.buildingShape,roofShape:p.roofShape,
        roofH:p.roofH,roofDir:p.roofDir,roofOrient:p.roofOrient,buffer,wallCount};
      buildingMeshes.set(p,mesh);
      renderStats.buildingsBuilt++;
      return mesh;
    }

    function projectBuilding(mesh,project,sun,opaque=false,W=Infinity,H=Infinity){
      const a=mesh.buffer,walls=[],roofs=[];
      for(let i=0,index=0;i<a.length;index++){
        const n=a[i++],flags=a[i++];
        const dot=a[i++]*sun[0]+a[i++]*sun[1]+a[i++]*sun[2];
        const pts=new Array(n);
        let depth=0;
        for(let j=0;j<n;j++){
          const point=project(a[i++],a[i++],a[i++]);
          pts[j]=point;depth+=point.depth;
        }
        // Reject back and off-frame faces before assigning styles, computing
        // lighting colours or allocating any visibility graph nodes.
        if(opaque){
          const q=pts[0];
          let area=0,l=q.x,r=q.x,t=q.y,b=q.y;
          for(let k=1;k<n;k++){
            const v=pts[k],u=pts[k-1];
            area+=(u.x-q.x)*(v.y-q.y)-(u.y-q.y)*(v.x-q.x);
            l=Math.min(l,v.x);r=Math.max(r,v.x);t=Math.min(t,v.y);b=Math.max(b,v.y);
          }
          if(area<=1e-9||l>W+3||r< -3||t>H+3||b< -3)continue;
        }
        (index<mesh.wallCount?walls:roofs).push({pts,fill:null,ink:null,weight:0,soft:false,holes:null,avgD:depth/n,dot,subtle:flags&1,foundation:flags&2,
          owner:mesh,convex:mesh.convex,minX:0,minY:0,maxX:0,maxY:0,minD:0,maxD:0,dx:0,dy:0,origin:0,
          tested:-1,visit:0,behind:null,intersect:null,cuts:null});
      }
      if(mesh.openings&&roofs.length)roofs[0].holes=mesh.openings.map(r=>r.map(p=>project(...p)));
      return {walls,roofs};
    }

    // Instant shadows can intersect thousands of grid faces. Cache in world
    // space so orbit, zoom and callout changes require projection only.
    const shadowGeometry=new WeakMap();
    function getShadowGeometry(bldgLayer,sunVec,draped){
      const t=state.terrain,dem=draped?t.heightsM:null;
      const key=[...sunVec,state.siteClipShape,state.heightScale,state.siteRadiusM,t.gridSize,t.reliefScale,
        bldgLayer.primitives.length].join("|");
      const previous=shadowGeometry.get(bldgLayer.primitives);
      if(previous?.key===key&&previous.dem===dem)return previous.chunks;
      const chunks=[];
      let buffer=[],length=0;
      const flush=()=>{
        if(!buffer.length)return;
        length+=buffer.length;
        chunks.push(new Float64Array(buffer));buffer=[];
      };
      const pack=poly=>{
        buffer.push(poly.length);
        for(const [x,y] of poly)buffer.push(x,y,draped?sampleTerrainSlabZ(x,y):0);
        if(buffer.length>8192)flush();
      };
      const append=poly=>{
        if(!draped)return pack(poly);
        for(const tri of triangulatePolygonWithHoles(poly,[])){
          for(const piece of clipPolyToTerrainGrid(ensureCCW(tri),t.gridSize))pack(piece);
        }
      };
      const plateClip=cadSitePlate();
      const invZ = 1 / sunVec[2], hScale = state.heightScale || 1;
      bldgLayer.primitives.forEach(p => {
        if (p.schematicWheel || p.type !== "poly" || !p.h || !p.points || p.points.length < 3) return;
        const sTop = [-sunVec[0] * Math.min(125, p.h * hScale * invZ), -sunVec[1] * Math.min(125, p.h * hScale * invZ)];
        const sBot = [-sunVec[0] * Math.min(125, (p.minH || 0) * hScale * invZ), -sunVec[1] * Math.min(125, (p.minH || 0) * hScale * invZ)];
        const cr = clipPolygonToConvex(ensureCCW(p.points.map(pt => [pt[0] + sTop[0], pt[1] + sTop[1]])), plateClip);
        if (cr.length >= 3) append(cr);
        for (let i = 0; i < p.points.length; i++) {
          const j = (i + 1) % p.points.length, a = p.points[i], b = p.points[j];
          const cq = clipPolygonToConvex(ensureCCW([[a[0] + sBot[0], a[1] + sBot[1]], [b[0] + sBot[0], b[1] + sBot[1]], [b[0] + sTop[0], b[1] + sTop[1]], [a[0] + sTop[0], a[1] + sTop[1]]]), plateClip);
          if (cq.length >= 3) append(cq);
        }
      });
      flush();
      if(length<=1048576)shadowGeometry.set(bldgLayer.primitives,{key,dem,chunks});
      else shadowGeometry.delete(bldgLayer.primitives);
      return chunks;
    }
