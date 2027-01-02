    // Flat face depth is affine in drawing XY (reciprocal distance in
    // perspective). Resolve the part occluded by a previously painted face
    // analytically. The same rings clip Canvas and editable SVG paths.
    function visibleArchitecture(faces,W,H,projection,fov){
      const f=projection==="persp"?Math.max(105,250/clamp(fov||1,.35,2.2)):0;
      const depth=q=>f?q.depth*f/Math.max(22,f-q.depth):q.depth;
      const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
      const eps=1e-7;
      const visible=[];
      for(const face of faces){
        const ring=face.pts,a=ring[0];
        let left=a.x,right=a.x,top=a.y,bottom=a.y;
        let area=0,b,c,det=0,min=Infinity,max=-Infinity;
        for(let j=0;j<ring.length;j++){
          const q=ring[j],d=depth(q);
          min=Math.min(d,min);max=Math.max(d,max);
          left=Math.min(left,q.x);right=Math.max(right,q.x);
          top=Math.min(top,q.y);bottom=Math.max(bottom,q.y);
          if(j<2)continue;
          const s=cross(a,ring[j-1],q);area+=s;
          if(Math.abs(s)>Math.abs(det)){b=ring[j-1];c=q;det=s;}
        }
        if(area<=1e-9||!det||left>W+3||right< -3||top>H+3||bottom< -3)continue;
        const z=depth(a),db=(depth(b)-z)/det,dc=(depth(c)-z)/det;
        face.dx=db*(c.y-a.y)-dc*(b.y-a.y);
        face.dy=dc*(b.x-a.x)-db*(c.x-a.x);
        face.origin=z-face.dx*a.x-face.dy*a.y;
        face.minX=left;face.maxX=right;face.minY=top;face.maxY=bottom;face.minD=min;face.maxD=max;
        visible.push(face);
      }
      visible.sort((a,b)=>a.avgD-b.avgD);
      // Uniform screen bins have bounded storage even for towers. Only earlier
      // faces that could actually be in front require a clipping operation.
      const size=18,nx=Math.ceil(W/size),ny=Math.ceil(H/size),bins=Array(nx*ny);
      const at=(a,q)=>a.dx*q.x+a.dy*q.y+a.origin;
      const above=(a,b)=>a.pts.some(q=>depth(q)-at(b,q)>eps);
      const cut=(r,plane)=>{
        const out=[];
        let p=r.at(-1),d=depth(p)-at(plane,p);
        for(const q of r){
          const e=depth(q)-at(plane,q);
          if((d>0)!==(e>0)){
            const t=d/(d-e);
            out.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
          }
          if(e>0)out.push(q);
          p=q;d=e;
        }
        return out;
      };
      // If a line through an edge separates two convex polygons they have
      // no interior overlap. Never apply this shortcut to concave rings.
      const separated=(a,b)=>{
        if(a.pts.length>4)return false;
        const p=a.pts,n=p.length;
        for(let i=0;i<n;i++)if(cross(p[i],p[(i+1)%n],p[(i+2)%n])< -eps)return false;
        for(let i=0;i<n;i++){
          const x=p[i],y=p[(i+1)%n];
          let inside=false;
          if(Math.abs(x.x-y.x)+Math.abs(x.y-y.y)<eps)continue;
          for(const q of b.pts)if(cross(x,y,q)>eps){inside=true;break;}
          if(!inside)return true;
        }
        return false;
      };
      // A depth change outside the common silhouette doesn't require
      // splitting. The extrema of the linear difference lie on vertices of
      // the projected intersection, including edge crossings.
      const inside=(p,ring)=>{
        let hit=false,a=ring.at(-1);
        for(const b of ring){
          if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
          a=b;
        }
        return hit;
      };
      const overlap=(a,b)=>{
        let order=0;
        const record=(x,y)=>{
          const d=(a.dx-b.dx)*x+(a.dy-b.dy)*y+a.origin-b.origin;
          if(d>eps)order|=1;
          if(d< -eps)order|=2;
        };
        for(const q of a.pts)if(inside(q,b.pts))record(q.x,q.y);
        for(const q of b.pts)if(inside(q,a.pts))record(q.x,q.y);
        if(order===3)return order;
        let p=a.pts.at(-1);
        for(const q of a.pts){
          let u=b.pts.at(-1);
          for(const v of b.pts){
            const f=cross(p,q,u),g=cross(p,q,v);
            if(f*g<=0&&f!==g&&cross(u,v,p)*cross(u,v,q)<=0){
              const t=f/(f-g);record(u.x+t*(v.x-u.x),u.y+t*(v.y-u.y));
            }
            u=v;
          }
          p=q;
        }
        return order;
      };
      for(let i=0;i<visible.length;i++){
        const a=visible[i],x0=Math.max(0,Math.floor(a.minX/size)),x1=Math.min(nx-1,Math.floor(a.maxX/size));
        const y0=Math.max(0,Math.floor(a.minY/size)),y1=Math.min(ny-1,Math.floor(a.maxY/size));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const bin=bins[y*nx+x]??=[];
          for(const b of bin){
            if(b.tested===i||b.minX>=a.maxX-eps||b.maxX<=a.minX+eps||
               b.minY>=a.maxY-eps||b.maxY<=a.minY+eps)continue;
            b.tested=i;
            if(a.owner===b.owner&&a.convex&&a.owner)continue;
            // The sign of the plane difference over either polygon bounds
            // its sign over the intersection. Most overlaps have one order.
            const front=b.maxD>a.minD+eps&&above(b,a)&&a.pts.some(q=>at(b,q)-depth(q)>eps);
            if(!front&&b.maxD<=a.minD+eps){
              (a.behind??=[]).push(b);continue;
            }
            if(separated(a,b)||separated(b,a))continue;
            const back=a.maxD>b.minD+eps&&above(a,b)&&b.pts.some(q=>at(a,q)-depth(q)>eps);
            const relation=!front?1:!back?2:overlap(a,b);
            if(!relation)continue;
            if(relation===1){(a.behind??=[]).push(b);continue;}
            if(relation===2){(b.behind??=[]).push(a);continue;}
            (a.intersect??=[]).push(b);
            (b.intersect??=[]).push(a);
          }
          bin.push(a);
        }
      }
      const ordered=[],stack=[];
      // Iterative depth-first traversal also handles long chains in plan.
      for(const face of visible){
        if(face.visit)continue;
        stack.push(face);
        while(stack.length){
          const a=stack.at(-1);
          a.visit=1;
          const b=a.behind?.pop();
          if(b){
            if(!b.visit)stack.push(b);
            else if(b.visit===1)(b.intersect??=[]).push(a);
            continue;
          }
          for(const other of a.intersect||[]){
            if(other.visit!==2)continue;
            const ring=cut(other.pts,a);
            if(ring.length<3)continue;
            const holes=other.holes?.map(r=>cut(r,a)).filter(r=>r.length>=3)||[];
            (a.cuts??=[]).push([ring,...holes]);
          }
          a.visit=2;ordered.push(a);stack.pop();
        }
      }
      return ordered;
    }
