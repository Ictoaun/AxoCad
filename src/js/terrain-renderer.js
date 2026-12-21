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

    function getTerrainMesh(pixelsPerSlab,exact){
      const t=state.terrain, N=t.gridSize;
      const key=[N,t.enabled,t.minM,t.reliefScale,state.siteRadiusM].join("|");
      if(!terrainGeometry||terrainGeometry.key!==key||terrainGeometry.heights!==t.heightsM){
        terrainGeometry={key,heights:t.heightsM,errors:new Map()};
      }
      const step=terrainStride(t,pixelsPerSlab,exact);
      if(terrainGeometry.mesh?.step===step)return terrainGeometry.mesh;
      const last=(N-1)/step,n=last+1;
      const xyz=new Float32Array(n*n*3),indices=new Uint32Array(6*last*last);
      let j=0;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        const i=y*n+x;
        xyz[3*i]=100*x/last-50;
        xyz[3*i+1]=100*y/last-50;
        xyz[3*i+2]=gridNodeSlabZ(y*step,x*step);
        if(x===last||y===last)continue;
        indices[j++]=i;indices[j++]=i+1;indices[j++]=i+n+1;
        indices[j++]=i;indices[j++]=i+n+1;indices[j++]=i+n;
      }
      return terrainGeometry.mesh={step,n,xyz,indices};
    }

    function paintCanvasTerrain(pen,mesh,texture,project){
      const {n,xyz,indices}=mesh,count=indices.length/3;
      const depth=new Float64Array(count),order=new Uint32Array(count);
      const points=new Array(n*n),uv=new Array(n*n),scale=(texture.size-1)/(n-1);
      for(let i=0;i<points.length;i++){
        points[i]=project(xyz[i*3],xyz[i*3+1],xyz[i*3+2]);
        uv[i]=[(i%n)*scale,Math.floor(i/n)*scale];
      }
      for(let i=0;i<count;i++){
        order[i]=i;
        depth[i]=points[indices[i*3]].depth+points[indices[i*3+1]].depth+points[indices[i*3+2]].depth;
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
