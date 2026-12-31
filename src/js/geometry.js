    // Boolean operations use closed rings. Internal faces omit the duplicate end.
    function polygonParts(multi){
      const result=[];
      for(const rings of multi){
        const [points,...holes]=rings.map(repairSiteRing);
        if(!isSimpleRing(points)||!holes.every(isSimpleRing))continue;
        result.push({points:ensureCCW(points),holes:holes.map(h=>ensureCCW(h).slice().reverse())});
      }
      return result;
    }

    function clipFaces(outer,holes,plate,exact=false){
      if(!exact&&!holes.length){
        const points=repairSiteRing(clipPolygonToConvex(ensureCCW(outer),plate));
        if(points.length<3)return [];
        if(isSimpleRing(points))return [{points:ensureCCW(points),holes:[]}];
      }
      // Clip holes together with their parent. A notch or a disconnected
      // component must never be closed across the plate edge.
      try{return polygonParts(polygonEngine.intersection([outer,...holes],[plate]));}
      catch{return [];}
    }

    // Only at a shared river/coast vertex. At an acute V the mapped channel
    // becomes a zero-width point. Follow the bisector INSIDE both mapped banks,
    // tapering into them, without joining unrelated water by proximity.
    function riverJunctions(lines,seas,plate,radius,land,water,transport){
      const results=[],vertices=new Map(),key=p=>p.map(x=>x.toFixed(6)).join(',');
      for(const {points} of seas)points.forEach((p,i)=>vertices.set(key(p),{points,i}));
      for(const line of lines){
        if(!['river','tidal_channel','canal'].includes(line.waterway))continue;
        const o=line.points.at(-1),prev=line.points.at(-2),hit=vertices.get(key(o));
        if(!hit||!prev||projectToBoundary(o,plate).distance<1e-5)continue;
        const {points,i}=hit;
        const vec=p=>[p[0]-o[0],p[1]-o[1]],len=v=>Math.hypot(...v);
        const unit=v=>v.map(x=>x/len(v)),dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
        const a=vec(points.at(i-1)),b=vec(points[(i+1)%points.length]);
        if(!len(a)||!len(b)||dot(unit(a),unit(b))<0.88)continue;
        const d=unit(unit(a).map((x,j)=>x+unit(b)[j]));
        if(dot(d,unit(vec(prev)))>-.85)continue;
        const half=Math.min(line.widthM,30)*24/radius;
        const sin=Math.abs(d[0]*unit(a)[1]-d[1]*unit(a)[0]);
        const reach=Math.min(half*8,len(a)*.98,len(b)*.98,half/sin);
        const at=(t,w)=>[o[0]+t*d[0]-w*d[1],o[1]+t*d[1]+w*d[0]];
        if(!(reach>half)||![.25,.5,1].every(t=>pointInPoly(...at(reach*t,0),points)))continue;
        const end=reach*sin;
        // A limited width estimate, never a new surveyed bank or flood source.
        const bridge=[at(-half*.2,-half*.85),at(reach,-end),at(reach,end),at(-half*.2,half*.85)];
        const near=ring=>ring.some((p,j)=>distPtToSeg(...o,...p,...ring[(j+1)%ring.length])<=reach+half)||pointInPoly(...o,ring);
        const barriers=land.filter(p=>!p.bridge&&near(p.points)).map(p=>[p.points,...(p.holes||[])]);
        for(const path of transport){
          if(path.bridge||!path.points)continue;
          const w=(path.widthM||0)*24/radius;
          for(let j=1;j<path.points.length;j++){
            const p=path.points[j-1],q=path.points[j],dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);
            if(!length||!w||distPtToSeg(...o,...p,...q)>reach+half+w)continue;
            const edge=(u,k)=>[u[0]+dy*k*w/length,u[1]-dx*k*w/length];
            barriers.push([[edge(p,-1),edge(q,-1),edge(q,1),edge(p,1)]]);
          }
        }
        for(const p of water)for(const hole of p.holes||[])if(near(hole))barriers.push([hole]);
        try{
          let clipped=polygonEngine.intersection([bridge],[plate]);
          if(barriers.length)clipped=polygonEngine.difference(clipped,barriers);
          for(const face of polygonParts(clipped)){
            if(!pointInPoly(...at(.25*half,0),face.points))continue;
            results.push({...face,type:'poly',closed:true,waterType:'river mouth',estimatedWidth:true,
              estimatedCover:true,source:'OpenStreetMap · estimated river mouth width'});
          }
        }catch{/* Leave original mapped geometry intact on ambiguous input. */}
      }
      return results;
    }

    // Intersect only nearby ground polygons in slab coordinates. Retain
    // original vertices when the extent is unchanged, including shared walls.
    function reconcileGround(groups,masks,radius,audit,mode){
      const polygon=p=>[p.points,...(p.holes||[])];
      const net=rings=>rings.reduce((v,r,i)=>v+(i?-1:1)*Math.abs(signedPolyArea(r)),0);
      const m2=(radius/48)**2;
      const use=p=>p.type==="poly"&&!p.bridge&&!p.canopy&&!p.treeCrown;
      function entry(face,rank=-1){
        let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
        for(const [x,y] of face.points){
          minX=Math.min(x,minX);minY=Math.min(y,minY);maxX=Math.max(x,maxX);maxY=Math.max(y,maxY);
        }
        return {minX,minY,maxX,maxY,rank,face};
      }
      const blockers=masks.filter(use).map(p=>entry(p)),prior=new Map();
      if(mode==="paving"){
        // Prefer a specific parking polygon to a parent yard, then the
        // outer lot to contained spaces. Never bridge disjoint components.
        for(const group of groups)for(const p of group.slice().sort((a,b)=>net(polygon(b))-net(polygon(a)))){
          if(use(p)){prior.set(p,blockers.length);blockers.push(entry(p,blockers.length));}
        }
      }
      if(!blockers.length)return;
      const index=makeSiteIndex(blockers);
      const inc=k=>audit[k]=(audit[k]||0)+1;
      for(const group of groups){
        const next=[];
        for(const p of group){
          if(!use(p)){next.push(p);continue;}
          const rank=prior.get(p)??Infinity,{minX,minY,maxX,maxY}=blockers[rank]||entry(p);
          const nearby=(index?.query(minX,minY,maxX,maxY)??blockers)
            .filter(b=>b.rank<rank&&b.minX<maxX&&b.minY<maxY&&b.maxX>minX&&b.maxY>minY);
          if(!nearby.length){next.push(p);continue;}
          try{
            const subject=polygon(p),diff=polygonEngine.difference([subject],nearby.map(b=>polygon(b.face)));
            // Only discard difference slivers below the importer's existing
            // 0.05 square metre floor, never a whole valid source polygon.
            const remaining=diff.filter(q=>net(q)*m2>(mode==="analysis"?0:.05)),parts=polygonParts(remaining);
            if(parts.length!==remaining.length)throw Error("Invalid surface difference");
            const loss=(net(subject)-remaining.reduce((v,q)=>v+net(q),0))*m2;
            if(loss< -1e-5)throw Error("Surface area grew");
            if(loss<1e-7){next.push(p);continue;}
            // A coarse building is insufficient evidence to discard a
            // complete detailed parcel. Preserve and flag such conflicts.
            if(!parts.length&&mode==="supplement")throw Error("Conflicting footprint");
            if(!parts.length){
              if(mode==="paving"&&p.sourceRef){
                audit.absorbed??=[];
                if(audit.absorbed.length<300)audit.absorbed.push({ref:p.sourceRef,type:p.surfaceType});
              }
              inc(mode==="paving"?"overlapped":"coveredGreen");continue;
            }
            inc(mode==="paving"?"trimmed":mode==="park"?"parkTrims":"supplementTrims");
            const meta=mode==="supplement"?{surfaceConflict:true,estimatedBoundary:true,
              sourceIds:[...new Set([...(p.sourceIds||[]),...nearby.flatMap(b=>b.face.sourceIds||[])])]}:{};
            for(const part of parts)next.push({...p,...part,...meta,groundTrim:true,
              ...(mode==="paving"?{sourceBoundary:p.sourceBoundary||subject}:{})});
          }catch{
            inc("unresolved");next.push({...p,surfaceConflict:true});
          }
        }
        group.length=0;
        for(const p of next)group.push(p);
      }
    }
