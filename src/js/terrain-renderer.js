    // Fast path for the live textured surface. Vector passes, wireframes and
    // all downloads continue to use the full grid and exact source polygons.
    let terrainGeometry=null,terrainFrame=null;
    function terrainStride(t,pixelsPerSlab,exact=false){
      if(exact||state.projection==="persp"||!t.heightsM||!t.enabled)return 1;
      const N=t.gridSize, last=N-1, heights=t.heightsM;
      const scale=Math.abs(t.reliefScale??1)*pixelsPerSlab*(state.projection==="dim"?1.04:1)/getMetersPerSlab();
      let best=1;
      // Coarse faces are unions of fine triangles with the same diagonal.
      // The maximum difference between the two planes occurs at a fine node.
      for(let step=2;step<=8&&last%step===0&&last/step>=8;step*=2){
        let error=terrainGeometry.errors.get(step);
        if(error===undefined){
          error=0;
          for(let y=0;y<N;y++)for(let x=0;x<N;x++){
            const i=Math.min(last-step,x-x%step),j=Math.min(last-step,y-y%step);
            const u=(x-i)/step,v=(y-j)/step,k=j*N+i;
            const a=heights[k],b=heights[k+step],d=heights[k+step*N],c=heights[k+step*(N+1)];
            const z=u>=v?a+(b-a)*u+(c-b)*v:a+(d-a)*v+(c-d)*u;
            error=Math.max(error,Math.abs(z-heights[y*N+x]));
          }
          terrainGeometry.errors.set(step,error);
        }
        if(error*scale>.32)break;
        best=step;
      }
      return best;
    }

    // The source DEM has a sampling halo. Trim it in XY before projection,
    // retaining the original face id for every clipped fan triangle. Share
    // edge vertices across the top, side walls, depth mask and both backends.
    const plateLayouts=new Map();
    function terrainLayout(n){
      const key=n+"/"+state.siteClipShape;
      if(plateLayouts.has(key))return plateLayouts.get(key);
      const xy=[],indices=[],triangles=[],lookup=new Map(),plate=cadSitePlate();
      const vertex=p=>{
        const key=p[0].toFixed(9)+","+p[1].toFixed(9);
        if(!lookup.has(key)){lookup.set(key,xy.length);xy.push(p);}
        return lookup.get(key);
      };
      const cell=100/(n-1),limit=state.siteClipShape==="circle"?48*Math.cos(Math.PI/48):48;
      const interior=state.siteClipShape==="circle"?(x,y)=>Math.hypot(x,y)<=limit:(x,y)=>Math.max(x,y)<=limit;
      for(let r=0;r<n-1;r++)for(let c=0;c<n-1;c++){
        const x=c*cell-50,y=r*cell-50;
        const inside=interior(Math.abs(x+cell/2)+cell/2,Math.abs(y+cell/2)+cell/2);
        const a=[x,y],b=[x+cell,y],d=[x,y+cell],e=[x+cell,y+cell];
        for(const k of [0,1]){
          const tri=k?[a,e,d]:[a,b,e],ring=inside?tri:clipPolygonToConvex(tri,plate,1e-9);
          const ids=ring.map(vertex),faceId=2*(r*(n-1)+c)+k;
          for(let i=2;i<ids.length;i++){
            if(Math.abs(signedPolyArea([ring[0],ring[i-1],ring[i]]))<1e-12)continue;
            const id=[ids[0],ids[i-1],ids[i]];
            indices.push(...id);triangles.push({r,c,k,faceId,id});
          }
        }
      }
      const edges=plate.map((a,i)=>terrainSegmentPoints(a,plate[(i+1)%plate.length],n));
      const layout={xy,indices:new Uint32Array(indices),triangles,edges};
      if(plateLayouts.size>=10)plateLayouts.delete(plateLayouts.keys().next().value);
      plateLayouts.set(key,layout);return layout;
    }

    function getTerrainMesh(pixelsPerSlab,exact){
      const t=state.terrain, N=t.gridSize;
      const key=[N,t.enabled,t.minM,t.reliefScale,state.siteRadiusM,state.siteClipShape].join("|");
      if(!terrainGeometry||terrainGeometry.key!==key||terrainGeometry.heights!==t.heightsM){
        terrainGeometry={key,heights:t.heightsM,errors:new Map()};
      }
      const step=terrainStride(t,pixelsPerSlab,exact);
      if(terrainGeometry.mesh?.step===step)return terrainGeometry.mesh;
      const n=(N-1)/step+1,layout=terrainLayout(n),xyz=new Float32Array(layout.xy.length*3);
      layout.xy.forEach(([x,y],i)=>xyz.set([x,y,sampleTerrainSlabZ(x,y)],3*i));
      return terrainGeometry.mesh={step,n,xyz,...layout};
    }

    function paintCanvasTerrain(pen,mesh,texture,project){
      const {n,xyz,indices}=mesh,count=indices.length/3;
      const key=terrainPaintOrder(n),depth=new Float64Array(count),order=new Uint32Array(count);
      const points=new Array(xyz.length/3),uv=new Array(points.length),scale=(texture.size-1)/100;
      for(let i=0;i<points.length;i++){
        points[i]=project(xyz[i*3],xyz[i*3+1],xyz[i*3+2]);
        uv[i]=[(xyz[3*i]+50)*scale,(xyz[3*i+1]+50)*scale];
      }
      for(let i=0;i<count;i++){
        order[i]=i;
        const {r,c,k}=mesh.triangles[i];depth[i]=key(r,c,k);
      }
      order.sort((a,b)=>depth[a]-depth[b]);
      for(const i of order){
        const a=indices[i*3],b=indices[i*3+1],c=indices[i*3+2];
        drawTexturedTri(pen,texture.tex,texture.size,points[a],points[b],points[c],uv[a],uv[b],uv[c]);
      }
    }

    function paintTerrainPreview(target,texture,project,view){
      const {W,H,dpr,cx,cy,unitScale,analysisVisible}=view;
      const mesh=getTerrainMesh(unitScale*dpr,analysisVisible);
      renderStats.terrainFaces=mesh.indices.length/3;
      renderStats.terrainStride=mesh.step;
      if(preferGPU&&state.projection!=="persp"&&state.terrain.showMesh&&paintWebGLTerrain(target,mesh,texture,view)){
        terrainFrame=null;
        return;
      }
      setTerrainBackend("Canvas");
      const width=canvas.width,height=canvas.height;
      const key=[width,height,W,H,dpr,cx,cy,unitScale,state.yaw,state.pitch,state.projection,
        state.perspFov,cachedTerrainTexKey,texture.key].join("|");
      if(terrainFrame?.key===key&&terrainFrame.mesh===mesh&&terrainFrame.source===texture.tex){
        renderStats.terrainReuses++;
      }else{
        const surface=terrainFrame?.surface||document.createElement("canvas");
        // Never add a full-size backing store for an unusually large viewport.
        if(width*height>4194304){terrainFrame=null;paintCanvasTerrain(target,mesh,texture,project);return;}
        if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
        const pen=surface.getContext("2d");
        if(!pen){paintCanvasTerrain(target,mesh,texture,project);return;}
        pen.setTransform(dpr,0,0,dpr,0,0);pen.clearRect(0,0,W,H);
        paintCanvasTerrain(pen,mesh,texture,project);
        terrainFrame={mesh,key,source:texture.tex,surface};
      }
      target.save();target.setTransform(1,0,0,1,0,0);
      target.drawImage(terrainFrame.surface,0,0);target.restore();
    }

    // Order height-field cells along the camera ray in plan. Sorting by the
    // mean *3D* depth of a triangle can move a distant summit past the valley
    // in front. The two faces in a cell are divided by the x=y diagonal.
    function terrainPaintOrder(n){
      const a=state.yaw*Math.PI/180,u=Math.sin(a),v=Math.cos(a);
      const eye=state.projection==="persp"?
        Math.cos(clamp(state.pitch,1,90)*Math.PI/180)*250/clamp(state.perspFov||1,.35,2.2):Infinity;
      const rx=(50+eye*u)*(n-1)/100,ry=(50+eye*v)*(n-1)/100;
      if(!Number.isFinite(eye))return (r,c,k)=>Math.sign(u)*c+Math.sign(v)*r+(u>v?1-k:k)*.25;
      return (r,c,k)=>-Math.abs(c+.5-rx)-Math.abs(r+.5-ry)+(rx-c>ry-r?1-k:k)*1e-7;
    }

    // An object on or above a single-valued DEM can only disappear behind
    // another hill where its sightline enters a back-facing triangle. Index
    // these folds alone. Test depth per point instead of hiding whole features
    // by centroid. Works on the Canvas overlay above WebGL and in vector SVG.
    function terrainOcclusion(project,W,H){
      const {gridSize:n}=state.terrain,folds=[];
      const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
      const f=state.projection==="persp"?250/clamp(state.perspFov||1,.35,2.2):0;
      const depth=p=>f?p.depth*f/Math.max(22,f-p.depth):p.depth;
      function plane(a,b,c,area){
        const d=depth(a),u=(depth(b)-d)/area,v=(depth(c)-d)/area;
        const dx=u*(c.y-a.y)-v*(b.y-a.y),dy=v*(b.x-a.x)-u*(c.x-a.x);
        return p=>d+dx*(p.x-a.x)+dy*(p.y-a.y);
      }
      function add(a,b,c){
        const area=cross(a,b,c);
        if(area>=-1e-9)return;
        const minX=Math.min(a.x,b.x,c.x),maxX=Math.max(a.x,b.x,c.x);
        const minY=Math.min(a.y,b.y,c.y),maxY=Math.max(a.y,b.y,c.y);
        if(maxX<0||minX>W||maxY<0||minY>H)return;
        folds.push({minX,minY,maxX,maxY,ring:[a,b,c],at:plane(a,b,c,area)});
      }
      const layout=terrainLayout(n),points=layout.xy.map(([x,y])=>project(x,y,sampleTerrainSlabZ(x,y)));
      for(const {id:[a,b,c]} of layout.triangles)add(points[a],points[b],points[c]);
      if(!folds.length)return null;
      const index=makeSiteIndex(folds,Math.max(W,H));
      const query=(x,y,u,v)=>index?index.query(x,y,u,v):folds;
      const mix=(a,b,t)=>({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});
      function line(a,b){
        const removed=[];
        for(const {at,ring,minX,minY,maxX,maxY} of query(a.x,a.y,b.x,b.y)){
          if(Math.max(a.x,b.x)<minX||Math.min(a.x,b.x)>maxX||Math.max(a.y,b.y)<minY||Math.min(a.y,b.y)>maxY)continue;
          let lo=0,hi=1;
          function limit(v,w){
            if(v<0&&w<0)hi=-1;
            else if(v<0)lo=Math.max(lo,v/(v-w));
            else if(w<0)hi=Math.min(hi,v/(v-w));
          }
          limit(at(a)-depth(a)+1e-8,at(b)-depth(b)+1e-8);
          for(let i=0;i<3&&lo<hi;i++){
            const p=ring[i],q=ring[(i+1)%3];
            limit(-cross(p,q,a)+1e-8,-cross(p,q,b)+1e-8);
          }
          if(lo<hi)removed.push([lo,hi]);
        }
        if(!removed.length)return [[a,b]];
        let t=0;
        const out=[];
        for(const [lo,hi] of removed.sort((u,v)=>u[0]-v[0])){
          if(lo>t+1e-8)out.push([mix(a,b,t),mix(a,b,lo)]);
          t=Math.max(t,hi);
        }
        if(t<1-1e-8)out.push([mix(a,b,t),b]);
        return out;
      }
      function mask(points){
        const a=points[0],cuts=[];
        let x=a.x,y=a.y,u=x,v=y,b=a,c=a,area=0;
        for(let i=1;i<points.length;i++){
          const p=points[i],s=cross(a,points[i-1],p);
          if(Math.abs(s)>Math.abs(area)){b=points[i-1];c=p;area=s;}
          x=Math.min(x,p.x);u=Math.max(u,p.x);y=Math.min(y,p.y);v=Math.max(v,p.y);
        }
        if(Math.abs(area)<1e-9)return [];
        const surface=plane(a,b,c,area);
        for(const face of query(x,y,u,v)){
          if(face.maxX<x||face.minX>u||face.maxY<y||face.minY>v)continue;
          const poly=[];
          for(let i=0;i<3;i++){
            const p=face.ring[i],q=face.ring[(i+1)%3];
            const d=depth(p)-surface(p),e=depth(q)-surface(q);
            if(d>=0)poly.push([p.x,p.y]);
            if((d>=0)!==(e>=0)){
              const r=mix(p,q,d/(d-e));poly.push([r.x,r.y]);
            }
          }
          if(poly.length>=3)cuts.push([poly]);
        }
        return cuts.length?profileOp(2,rectProfile(x-4,y-4,u+4,v+4),cuts,1e5):null;
      }
      return {mask,line};
    }
