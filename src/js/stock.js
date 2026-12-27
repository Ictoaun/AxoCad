    // Manufacturing paths below use physical millimetres and north-positive Y.
    const stockBounds=m=>faceBounds({points:m.flat(2)});
    const cutProfiles=m=>fabRings(m).map(points=>({points,layer:"Cut",closed:true}));
    const pathMM=p=>p.points.reduce((d,q,i,r)=>i||p.closed?d+Math.hypot(q[0]-r[(i+r.length-1)%r.length][0],q[1]-r[(i+r.length-1)%r.length][1]):d,0);
    function tileGrid(job,s,index){
      const {o,span}=job,h=span/2;
      const stagger=o.stagger&&index%2&&o.frame!=="tiles";
      function axis(stock,size,n,delta,k){
        let d=o.tile==="auto"?stock-2*o.margin-s.kerf-(o.joint==="straight"?0:2*o.tab):o.tile==="grid"?span/n:size;
        if(d<=0||!Number.isFinite(d+delta)||span/d>1e5)throw Error("Tile interval incompatible with stock or margin.");
        if(o.avoidSeams&&o.tile==="grid"&&n>1&&!delta&&job.seamBoxes.length){
          // Keep a regular pitch and the site extent. Vary only the phase
          // within a quarter tile, accepting a change only for fewer cuts.
          const score=shift=>job.seamBoxes.reduce((sum,b)=>{
            const next=-h+shift+d*(1+Math.floor((b[k]+h-shift)/d));
            return sum+(next<b[k+2]?1:0);
          },0);
          let best=score(0);
          for(let j=1;j<=6;j++)for(const sign of [-1,1]){
            const test=d*sign*j/24,r=score(test);
            if(r<best){best=r;delta=test;}
          }
          job.report.seamShiftMm[k]=delta;
        }
        const edges=[-h];
        let a=-h+((d+delta+(stagger?d/2:0))%d+d)%d;
        if(a< -h+1e-6)a+=d;
        for(;a<h-1e-6;a+=d)edges.push(cadRound(a));
        return [...edges,h];
      }
      const xs=axis(s.width,o.tileWidth,o.cols,o.seamX,0),ys=axis(s.length,o.tileLength,o.rows,o.seamY,1);
      const cells=[];
      if(xs.length*ys.length*job.sheets.length*1600>256*1024**2)throw Error("Tile working set exceeds 256 MB. Increase tile size or reduce the number of plates.");
      for(let j=ys.length-2;j>=0;j--)for(let i=0;i<xs.length-1;i++){
        const x=xs[i],u=xs[i+1],y=ys[j],v=ys[j+1],id="R"+fabNumber(ys.length-2-j)+"C"+fabNumber(i);
        let region=rectProfile(x,y,u,v);
        if(o.joint!=="straight"){
          const a=o.tab;
          if(a<2*o.tolerance||Math.min(u-x,v-y)<6*a)throw Error("A tab cannot fit an edge tile. Reduce tab size or use straight seams.");
          const tab=(q,side)=>{
            const w=a*1.5,d=o.joint==="lock"?a*.35:0;
            return [[[[0,-w],[a,-w-d],[a,w+d],[0,w]].map(([t,r])=>side?[q+t,(y+v)/2+r]:[(x+u)/2+r,q+t])]];
          };
          if(i)region=fabMinus(region,tab(x,true));
          if(j)region=fabMinus(region,tab(y,false));
          if(i<xs.length-2)region=polygonEngine.union(region,tab(u,true));
          if(j<ys.length-2)region=polygonEngine.union(region,tab(v,false));
        }
        const full=region;
        if(o.jointGap){
          // Extend only the exterior edges before insetting. All outer site
          // dimensions are preserved, clearance applies only along seams.
          const d=o.jointGap/2;
          const expanded=mapProfile(region,([x,y])=>[Math.abs(Math.abs(x)-h)<1e-6?x+Math.sign(x)*d:x,
            Math.abs(Math.abs(y)-h)<1e-6?y+Math.sign(y)*d:y]);
          region=offsetProfile(expanded,-d,1e5);
          if(!region.length||region.length!==full.length)throw Error("Tile clearance collapses an edge. Reduce joint clearance.");
        }
        cells.push({region,full,id});
      }
      return cells;
    }

    function addFrames(job){
      const {o,mm,span,stack,sheets,report:r}=job;
      r.framedMm=[span,span];if(o.frame==="off")return;
      const a=o.border+o.gap,h=span/2;
      const frames=o.frame==="tiles"&&o.tile!=="off"?tileGrid(job,stack[0],0):[{region:rectProfile(-h,-h,h,h),id:"Site"}];
      if(o.frame==="tiles"&&(o.stagger||o.joint!=="straight"||o.tile==="auto"&&stack.some(s=>s.width!==stack[0].width||s.length!==stack[0].length||s.kerf!==stack[0].kerf)))
        throw Error("Tile frames need aligned straight seams. Use one grid or a perimeter frame.");
      let cols=new Set(),rows=new Set();
      for(const {region,id} of frames){
        const [x,y,u,v]=stockBounds(region);
        cols.add(x);rows.add(y);
        const m=fabMinus(rectProfile(x-a,y-a,u+a,v+a),rectProfile(x-o.gap,y-o.gap,u+o.gap,v+o.gap));
        let z=0;
        for(let i=0;i<o.frameCount;i++){
          const spec=plateSpec(o,"Frame_"+id+"_"+fabNumber(i),"Frame",o.frameStock);
          const shape=mapProfile(m,([x,y])=>[x/mm,-y/mm]);
          sheets.push({...spec,shape,bottom:z,paths:cutProfiles(m),tiled:false,units:4,faces:[],lines:[],layers:stack[0].layers,credits:r.credits});
          z+=spec.thickness;
        }
        r.frameHeightMm=z;
      }
      r.framedMm=[span+2*a*cols.size,span+2*a*rows.size].map(cadRound);
      if(frames.length>1)r.warnings.push("Individually framed tiles separate site edges by twice the frame width and gap. Fit as modules.");
    }

    function prepareStock(job,progress){
      const {o,mm,span,report:r,sheets}=job;
      const pieces=[],tiles=[],stock=new Map();
      const error=s=>r.errors.push(s),note=s=>r.warnings.push(s);
      progress("Subdividing plates and checking joints");
      r.seamShiftMm=[o.seamX,o.seamY];r.intentionalSeamAreaMm2=0;
      addFrames(job);
      sheets.sort((a,b)=>a.bottom-b.bottom);
      if(o.stagger&&o.joint!=="straight")note("Dry fit each interlocking layer before bonding.");
      if(o.toleranceStock>0)note("Worst-case stack variation ±"+cadRound(o.toleranceStock*job.stack.length)+" mm. Check actual stock.");
      const cuts=(s,shape)=>{
        const tool=offsetProfile(shape,s.kerf/2,1e5);
        if(s.kerf&&(shape.length!==tool.length||shape.flat().length!==tool.flat().length||tool.some(p=>!p.every(isSimpleRing))))
          error(s.id+" kerf would close or merge a profile. Reduce kerf or enlarge the model.");
        return tool;
      };
      function register(s){
        // Sheet numbers move when nesting changes. Follow the actual pieces,
        // invalidating assignments if the plate spec or subdivision changes.
        s.stockKey=JSON.stringify([s.material,s.colour,s.thickness,s.width,s.length,s.kerf,s.rotation,
          s.parent||null,stockBounds(s.nominal),cadRound(fabArea(s.nominal))]);
        const spec=o.sheetStock?.[s.id];
        if(spec?.key===s.stockKey){
          const {material,colour,width,length}=spec;
          if(typeof material!=="string"||!material.trim()||!/^#[0-9a-f]{6}$/i.test(colour)||
            ![width,length].every(v=>Number.isFinite(v)&&v>0))throw Error("Invalid cutting sheet for "+s.id);
          Object.assign(s,{material,colour,width,length});
        }else if(spec)note("Some sheet assignments no longer match the parts. Check the stock schedule.");
        pieces.push(s);
        const key=JSON.stringify([s.material,s.thickness,s.width,s.length,s.rotation,s.kerf]);
        if(!stock.has(key))stock.set(key,[]);
        stock.get(key).push(s);
      }
      let splitFeatures=0;
      for(const [i,s] of sheets.entries()){
        s.number=i+1;
        s.nominal=mapProfile(s.shape,([x,y])=>[cadRound(x*mm),cadRound(-y*mm)]);
        const tool=cuts(s,s.nominal);
        const marks=s.paths.filter(p=>p.layer!=="Cut");
        if(s.kerf)s.paths=[...cutProfiles(tool),...marks];
        if(!s.nominal.length||!s.paths.length)error(s.id+" has no material.");
        if(s.role==="Frame"){
          const check=checkCAD(s,o.tolerance);
          r.checks.push({id:s.id,thicknessMm:s.thickness,areaMm2:fabArea(s.nominal),components:1,...check});
          r.errors.push(...check.errors);
        }
        if(o.tile==="off"||!s.tiled||!["Terrain","Foundation","Insert"].includes(s.role)){register(s);continue;}
        let area=0;
        const cells=tileGrid(job,s,i);
        for(const {region,full,id} of cells){
          const nominal=fabMeet(s.nominal,region);
          if(o.jointGap){
            const loss=fabArea(fabMeet(s.nominal,full))-fabArea(nominal);
            r.intentionalSeamAreaMm2+=loss;area+=loss;
          }
          if(!nominal.length)continue;
          area+=fabArea(nominal);
          const tile={...s,id:s.id+"_"+id,tile:id,parent:s.id,nominal,shape:mapProfile(nominal,([x,y])=>[x/mm,-y/mm]),paths:cutProfiles(cuts(s,nominal))};
          // Intersect the strokes with the actual seam polygon, including tabs.
          const lineClip=fabBoundary([{shape:region}]);
          for(const p of marks)lineClip(...p.points,(_,a,b)=>{
            if(cadKey(a)!==cadKey(b))tile.paths.push({...p,points:[a.map(cadRound),b.map(cadRound)]});
          });
          const check=checkCAD(tile,o.tolerance);
          if(check.errors.length||check.counts.duplicates)error(tile.id+" invalid paths "+check.errors.join(", "));
          if(check.counts.smallProfiles)note(tile.id+" narrow tile fragments.");
          register(tile);tiles.push(tile);
        }
        if(Math.abs(area-fabArea(s.nominal))>Math.max(.0001,area*1e-8))error(s.id+" tile area mismatch");
        if(s.role==="Terrain"&&cells.length>1){
          const seams=cells.map(c=>stockBounds(c.region));
          for(const p of job.parts.filter(p=>!p.local)){
            const [x,y,u,v]=stockBounds(mapProfile(p.shape,([x,y])=>[x*mm,-y*mm]));
            if(!seams.some(([a,b,c,d])=>a<=x&&b<=y&&c>=u&&d>=v))splitFeatures++;
          }
        }
      }
      delete job.seamBoxes;
      if(r.intentionalSeamAreaMm2>0)note("Joint gaps deliberately remove "+r.intentionalSeamAreaMm2.toFixed(2)+" mm² across the stack. Use a jig to hold the original dimensions.");
      if(splitFeatures)note("Some parts span seams. Join the underlying tiles before placing buildings and bridges.");
      if(o.tile!=="off")note("Check seam bearings, edge fragments and registration after tiling.");
      job.tiles=tiles;job.layouts=[];
      const lengths=Object.fromEntries(fabOps.map(k=>[k,0]));
      for(const s of pieces)for(const p of s.paths)lengths[p.layer]+=pathMM(p);
      r.lengthsMm=lengths;
      r.tileCount=tiles.length;
      r.physicalPaths=pieces.reduce((a,s)=>a+s.paths.length,0);
      r.profileCount=sheets.length;
      r.physicalPlates=sheets.map(s=>({id:s.id,position:s.number,material:s.material,colour:s.colour,thicknessMm:s.thickness,bottomMm:s.bottom,kerfMm:s.kerf}));
      r.tileProfiles=tiles.map(t=>({id:t.id,plate:t.parent,material:t.material,colour:t.colour,thicknessMm:t.thickness,areaMm2:fabArea(t.nominal),boundsMm:stockBounds(t.nominal)}));
      r.assembledHeightMm=sheets.reduce((h,s)=>Math.max(h,s.bottom+s.thickness),0);
      let baseline=0,area=0,used=0,offcut=0;
      for(const group of stock.values()){
        const {material,thickness,width,length}=group[0];
        progress("Packing "+group.length+" profiles · "+material);
        const a=packStock(group,o,"grid");
        const b=o.nest==="grid"?a:packStock(group,o,o.nest);
        const pages=b.length>a.length&&a.length?a:b;
        const m={material,colours:[...new Set(group.map(s=>s.colour))],thicknessMm:thickness,width,length,blanks:group.length,sheets:pages.length,baseline:a.length};
        r.material.push(m);
        if(!pages.length){
          note(material+" "+thickness+" mm exceeds stock or margins. No layouts for this group. Tile it or increase stock.");
          continue;
        }
        baseline+=a.length;
        for(const page of pages){
          page.id="Stock_"+String(job.layouts.length+1).padStart(3,"0");
          verifyStock(page,o,error);
          area+=width*length;used+=page.area;
          offcut+=page.offcut.area;
          job.layouts.push(page);
        }
      }
      r.packing={complete:r.material.every(m=>m.sheets>0),sheets:job.layouts.length,baseline,stockMm2:area,partsMm2:used,
        wasteMm2:cadRound(area-used),reusableStripMm2:offcut,utilisation:area?cadRound(100*used/area):0};
      if(!r.packing.complete)note("Utilisation excludes any unpacked stock. Review individual plates.");
    }

    function packingConflict(a,b,spacing,reuse){
      const [x,y,u,v]=a.box,[l,d,r,t]=b.box;
      if(x>=r+spacing-1e-7||y>=t+spacing-1e-7||l>=u+spacing-1e-7||d>=v+spacing-1e-7)return false;
      if(!reuse)return true;
      const outline=p=>p.buffer??=offsetProfile(p.shape,spacing/2,1e5);
      return fabArea(fabMeet(outline(a),outline(b)))>1e-6;
    }
    function packStock(group,o,strategy){
      const pages=[],first=group[0],{width,length}=first;
      const m=o.margin+first.kerf,space=Math.max(.001,o.spacing+first.kerf);
      const items=group.map(s=>{
        const box=stockBounds(s.nominal),w=box[2]-box[0],h=box[3]-box[1];
        return {s,box,w,h};
      });
      if(!["grid","assembly"].includes(strategy))items.sort((a,b)=>Math.max(b.h,b.w)-Math.max(a.h,a.w)||b.w*b.h-a.w*a.h);
      // Bound placement search for large stadia and city blocks with a
      // sorted shelf pass. Validation still checks the generated geometry.
      const shelf=items.length>88;
      let cursor=m,rowY=m,rowHeight=0;
      for(const {s,box,w,h} of items){
        const [x,y,u,v]=box;
        let best=null;
        if(shelf&&cursor+w>width-m){cursor=m;rowY+=rowHeight+space;rowHeight=0;}
        if(shelf&&rowY+h>length-m){rowY=m;cursor=m;rowHeight=0;}
        for(let j=shelf?(cursor===m&&rowY===m?pages.length:pages.length-1):0;j<=pages.length;j++){
          const page=pages[j],items=page?.items||[];
          const candidates=shelf?[[cursor,rowY]]:[[m,m]];
          if(!shelf)for(const it of items){
            const [a,b,c,d]=it.box;
            candidates.push([c+space,b],[a,d+space]);
            if(strategy!=="grid")candidates.push([m,d+space],[c+space,m]);
            if(o.reuse&&strategy!=="grid")for(const poly of it.shape)for(const hole of poly.slice(1)){
              const [x,y]=faceBounds({points:hole});candidates.push([x+space,y+space]);
            }
          }
          const seen=new Set();
          for(const [l,b] of candidates){
            if(l+w>width-m+1e-7&&l+h>width-m+1e-7)continue;
            const key=cadKey([l,b]);if(seen.has(key))continue;seen.add(key);
            for(const angle of strategy==="grid"||!s.rotation?[0]:s.rotation===180?[0,180]:[0,90,180,270]){
              const swap=angle%180!==0,R=l+(swap?h:w),T=b+(swap?w:h);
              if(R>width-m+1e-7||T>length-m+1e-7)continue;
              const score=strategy==="travel"&&items.length?Math.hypot(l-items.at(-1).box[2],b-items.at(-1).box[1]):
                strategy==="offcut"?R*length+T:T*width+R;
              if(best&&score>=best.score)continue;
              const move=([a,c])=>[l+(angle===90?v-c:angle===180?u-a:angle===270?c-y:a-x),
                b+(angle===90?a-x:angle===180?v-c:angle===270?u-a:c-y)].map(cadRound);
              const obj={id:s.id,colour:s.colour,stockKey:s.stockKey,angle,box:[l,b,R,T],centreMm:[(l+R)/2,(b+T)/2],score,j,move};
              if(o.reuse&&strategy!=="grid")obj.shape=mapProfile(s.nominal,move);
              if(!shelf&&items.some(it=>packingConflict(obj,it,space,o.reuse&&strategy!=="grid")))continue;
              best=obj;
              if(strategy==="grid")break;
            }
            if(best&&strategy==="grid")break;
          }
          if(best)break;
        }
        if(!best)return [];
        const {move,j,...item}=best;
        if(shelf){cursor=item.box[2]+space;rowHeight=Math.max(rowHeight,item.box[3]-item.box[1]);}
        const page=pages[j]??={id:"",colour:s.colour,kerf:s.kerf,material:s.material,thickness:s.thickness,width,length,layers:s.layers,
          units:4,credits:s.credits,items:[],paths:[],lines:[],faces:[],area:0,view:[0,0,width,length]};
        item.shape??=mapProfile(s.nominal,move);
        item.pathStart=page.paths.length;
        for(const p of s.paths)page.paths.push({...p,points:p.points.map(move)});
        item.pathEnd=page.paths.length;
        page.items.push(item);page.area+=fabArea(s.nominal);
      }
      return pages;
    }
    function verifyStock(page,o,error){
      const {items,width,length}=page;
      let mx=0,my=0;
      for(const [i,it] of items.entries()){
        const delta=o.adjust[it.id]||[0,0];
        if(!delta.every(Number.isFinite)||delta.length!==2)throw Error("Invalid placement");
        if(delta.some(Boolean)){
          const move=([x,y])=>[x+delta[0],y+delta[1]];
          it.shape=mapProfile(it.shape,move);it.box=stockBounds(it.shape);it.centreMm=move(it.centreMm);
          for(const p of page.paths.slice(it.pathStart,it.pathEnd))p.points=p.points.map(move);
        }
        delete it.buffer;
        for(let j=0;j<i;j++)if(packingConflict(it,items[j],Math.max(.001,o.spacing+page.kerf),o.reuse))
          error(page.id+" collision or clearance violation at "+it.id);
        const [a,b,c,d]=it.box;
        if(Math.min(a,b,width-c,length-d)<o.margin-1e-6)error(page.id+" outside margin");
        mx=Math.max(mx,c+o.spacing);my=Math.max(my,d+o.spacing);
      }
      if(page.paths.some(p=>p.points.some(([x,y])=>Math.min(x,y,width-x,length-y)<-1e-6)))error(page.id+" toolpath outside stock");
      const right=Math.max(0,width-mx)*length,top=Math.max(0,length-my)*width;
      page.offcut={side:right>top?"right":"top",area:Math.max(right,top)};
      for(const it of items)delete it.buffer;
    }

    // A lamination split is reversible. Keep all face marks on the exposed
    // copy, preserve overall thickness and never merge unrelated contours.
    function splitLaminations(job){
      const slices=new Map();
      for(const s of job.stack){
        const n=job.o.overrides[s.id]?.split||1;
        if(n===1)continue;
        if(!Number.isSafeInteger(n)||n<1||s.thickness/n<.001||n*(s.paths.length+20)>2000000)
          throw Error("Check lamination count, available thickness and path memory for "+s.id);
        const pieces=Array.from({length:n},(_,i)=>({...s,original:s.id,split:n,fullThickness:s.thickness,
          id:i?s.id+"_Ply_"+fabNumber(i):s.id,name:s.name+" · "+(i+1)+"/"+n,
          bottom:cadRound(s.bottom+i*s.thickness/n),thickness:s.thickness/n,
          paths:i===n-1?s.paths:s.paths.filter(p=>p.layer==="Cut")}));
        pieces[0].original=null;
        slices.set(s,pieces);
      }
      if(!slices.size)return;
      for(const name of ["stack","terrain","sheets"])job[name]=job[name].flatMap(s=>slices.get(s)||[s]);
      job.report.terrainLayers=job.terrain.length;
      job.report.warnings.push("Equal laminations repeat cut outlines. Only the exposed ply receives marks.");
    }
