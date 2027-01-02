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

    // The near side of a convex plate occludes everything inside it. Join
    // adjoining wall strips into one face so raster and SVG viewers never
    // antialias internal edges separately. Only projection varies per orbit.
    let cachedRim;
    function terrainRim(raised){
      const t=state.terrain,n=raised?t.gridSize:2;
      const key=[raised,n,state.siteClipShape,t.minM,t.reliefScale,state.siteRadiusM].join("|");
      if(cachedRim?.key===key && cachedRim.dem===t.heightsM)return cachedRim.rings;
      const rings=terrainLayout(n).edges.map(edge=>edge.map(([x,y])=>[x,y,raised?sampleTerrainSlabZ(x,y):0]));
      cachedRim={key,dem:t.heightsM,rings};
      return rings;
    }
    function projectRim(raised,project){
      const runs=[],edges=terrainRim(raised).map(edge=>{
        const top=edge.map(p=>project(...p)),a=project(edge[0][0],edge[0][1],-2.4),b=project(edge.at(-1)[0],edge.at(-1)[1],-2.4);
        return frontTerrainFace(b,a,top[0])?null:{top,a,b};
      });
      const start=edges.indexOf(null)+1;
      let run;
      for(let i=0;i<edges.length;i++){
        const pts=edges[(i+start)%edges.length];
        if(!pts){run=null;continue;}
        if(!run){run={top:[pts.top[0]],bottom:[pts.a],corners:[]};runs.push(run);}
        // A joint is visible only between two consecutive front-facing walls.
        // DEM samples inside an edge and circle segments are never corners.
        else if(edges.length===4)run.corners.push([pts.top[0],pts.a]);
        run.top.push(...pts.top.slice(1));run.bottom.push(pts.b);
      }
      return runs;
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

    function frontTerrainFace(a,b,c){
      return (b.x-a.x)*(c.y-a.y)>(b.y-a.y)*(c.x-a.x);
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
        if(!frontTerrainFace(points[a],points[b],points[c])&&state.terrain.showMesh)continue;
        drawTexturedTri(pen,texture.tex,texture.size,points[a],points[b],points[c],uv[a],uv[b],uv[c]);
      }
    }

    // Canvas image filters operate on each triangle separately. At grazing
    // angles many triangles are under a pixel high and leave unpainted strips.
    // Resolve the closest front face at each sample before compositing the
    // terrain. Work only in the projected bounds of the folded mesh.
    let foldTexels;
    function paintFoldedTerrain(pen,mesh,texture,project,width,height,dpr){
      const {size,tex}=texture;
      if(size>2048||!state.terrain.showMesh||state.projection==="persp")return false;
      const key=texture.key+"|"+cachedTerrainTexKey;
      if(foldTexels?.tex!==tex||foldTexels.key!==key){
        const context=tex.getContext("2d");
        if(!context)return false;
        foldTexels={tex,key,data:context.getImageData(0,0,size,size).data};
      }
      let y0=height,y1=0,x0=width,x1=0;
      const v=mesh.xy.map(([x,y],i)=>{
        const q=project(x,y,mesh.xyz[i*3+2]);
        q.x*=dpr;q.y*=dpr;
        x0=Math.min(x0,q.x);x1=Math.max(x1,q.x);
        y0=Math.min(y0,q.y);y1=Math.max(y1,q.y);
        q.u=(x+50)*(size-1)/100;q.v=(y+50)*(size-1)/100;
        return q;
      });
      x0=Math.max(0,Math.floor(x0));x1=Math.min(width,Math.ceil(x1));
      y0=Math.max(0,Math.floor(y0));y1=Math.min(height,Math.ceil(y1));
      if(x0>=x1||y0>=y1)return true;
      const w=x1-x0,h=y1-y0;
      const frame=pen.createImageData(w,h),rgba=frame.data,src=foldTexels.data;
      const z=new Float32Array(w*h).fill(-Infinity);
      for(const {id:[i,j,k]} of mesh.triangles){
        const a=v[i],b=v[j],c=v[k],dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
        const area=dx*ey-dy*ex;if(area<=1e-10)continue;
        const l=Math.max(x0,Math.floor(Math.min(a.x,b.x,c.x))),r=Math.min(x1,Math.ceil(Math.max(a.x,b.x,c.x)));
        const top=Math.max(y0,Math.floor(Math.min(a.y,b.y,c.y))),end=Math.min(y1,Math.ceil(Math.max(a.y,b.y,c.y)));
        for(let y=top;y<end;y++)for(let x=l;x<r;x++){
          const px=x+.5-a.x,py=y+.5-a.y;
          const B=(px*ey-py*ex)/area,C=(dx*py-dy*px)/area,A=1-B-C;
          if(Math.min(A,B,C)<-1e-8)continue;
          const d=A*a.depth+B*b.depth+C*c.depth,t=(y-y0)*w+x-x0;
          if(z[t]>=d)continue;
          z[t]=d;
          const u=A*a.u+B*b.u+C*c.u,vv=A*a.v+B*b.v+C*c.v;
          const col=Math.floor(u),row=Math.floor(vv),fx=u-col,fy=vv-row;
          let offset=(row*size+col)*4;
          for(let ch=0;ch<3;ch++,offset++){
            const next=offset+size*4;
            rgba[4*t+ch]=(1-fy)*((1-fx)*src[offset]+fx*src[offset+4])+fy*((1-fx)*src[next]+fx*src[next+4]);
          }
          rgba[4*t+3]=255;
        }
      }
      pen.putImageData(frame,x0,y0);
      return true;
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
        if(!view.folded||!paintFoldedTerrain(pen,mesh,texture,project,width,height,dpr))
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
    let terrainVisibility;
    function viewOcclusion(project,W,H,cx,cy,unitScale,dpr){
      const t=state.terrain;
      const key=[W,H,cx,cy,unitScale,dpr,state.yaw,state.pitch,state.projection,state.perspFov,
        state.siteClipShape,state.siteRadiusM,t.gridSize,t.reliefScale,t.minM].join("|");
      if(terrainVisibility?.key===key&&terrainVisibility.dem===t.heightsM)return terrainVisibility.mask;
      const mask=terrainOcclusion(project,W,H,dpr);
      terrainVisibility={key,dem:t.heightsM,mask};
      return mask;
    }

    // Build the nearest fold once per live view, in device pixels. A wall or
    // shadow then needs just a plane comparison over its own pixel rectangle.
    // SVG and exports keep analytic clipping and never reuse viewport pixels.
    function foldRaster(folds,W,H,dpr){
      if(!dpr||W*H*dpr*dpr>8388608)return null;
      let left=W,top=H,right=0,bottom=0;
      for(const f of folds){
        left=Math.min(left,f.minX);right=Math.max(right,f.maxX);
        top=Math.min(top,f.minY);bottom=Math.max(bottom,f.maxY);
      }
      const a=Math.max(0,Math.floor(left*dpr)),b=Math.max(0,Math.floor(top*dpr));
      const w=Math.ceil(Math.min(W,right)*dpr)-a,h=Math.ceil(Math.min(H,bottom)*dpr)-b;
      if(w<=0||h<=0)return null;
      const table=new Float64Array(w*h).fill(-Infinity);
      for(const {ring,at,minY,maxY} of folds){
        const stop=Math.min(h,Math.ceil(maxY*dpr-b-.5));
        for(let j=Math.max(0,Math.ceil(minY*dpr-b-.5));j<stop;j++){
          const y=(b+j+.5)/dpr;
          let x0=Infinity,x1=-Infinity;
          for(let i=0;i<3;i++){
            const p=ring[i],q=ring[(i+1)%3];
            if((p.y>y)===(q.y>y))continue;
            const x=p.x+(y-p.y)*(q.x-p.x)/(q.y-p.y);
            x0=Math.min(x0,x);x1=Math.max(x1,x);
          }
          const end=Math.min(w,Math.ceil(x1*dpr-a-.5));
          for(let k=Math.max(0,Math.ceil(x0*dpr-a-.5));k<end;k++){
            const idx=j*w+k;
            table[idx]=Math.max(table[idx],at({x:(a+k+.5)/dpr,y}));
          }
        }
      }
      return (x,y,u,v,surface)=>{
        const l=Math.floor((x-2)*dpr),r=Math.ceil((u+2)*dpr);
        const start=Math.floor((y-2)*dpr),stop=Math.ceil((v+2)*dpr);
        if(r<=a||l>=a+w||stop<=b||start>=b+h)return null;
        let spans=null,covered=0;
        for(let j=Math.max(start,b);j<Math.min(stop,b+h);j++){
          const ordinate=(j+.5)/dpr;
          let from=-1;
          const run=end=>{
            spans??=new Path2D();
            covered+=end-from;
            spans.rect(from/dpr,j/dpr,(end-from)/dpr,1/dpr);
          };
          for(let k=Math.max(l,a);k<Math.min(r,a+w);k++){
            const z=table[(j-b)*w+k-a];
            if(z!==-Infinity&&z>surface({x:(k+.5)/dpr,y:ordinate})+1e-8){
              if(from<0)from=k;
            }else if(from>=0){run(k);from=-1;}
          }
          if(from>=0)run(Math.min(r,a+w));
        }
        if(!spans)return null;
        if(covered===(r-l)*(stop-start))return [];
        spans.rect(l/dpr,start/dpr,(r-l)/dpr,(stop-start)/dpr);
        return spans;
      };
    }

    function terrainOcclusion(project,W,H,dpr=0){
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
      const raster=foldRaster(folds,W,H,dpr);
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
        if(raster)return raster(x,y,u,v,surface);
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
