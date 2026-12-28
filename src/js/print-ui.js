    // Orthographic views rasterise the same triangles as the encoders.
    // A depth buffer avoids sorting whole overlapping triangles by centroid.
    function drawPrintPreview(canvas,items,bed,o,view,explode){
      const w=canvas.width=Math.max(1,Math.round(canvas.clientWidth*1.5));
      const h=canvas.height=Math.max(1,Math.round(canvas.clientHeight*1.5));
      if(w<3||h<3)return;
      if(!items.length)throw Error("No components in this view.");
      const ctx=canvas.getContext("2d"),pix=ctx.createImageData(w,h),depth=new Float32Array(w*h).fill(-Infinity);
      const a=view.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a),e=view.pitch*Math.PI/180,b=Math.sin(e),k=Math.cos(e);
      const palette={terrain:[211,202,181],building:[225,231,228],bridge:[183,143,105],water:[117,180,219],rail:[139,124,149]};
      const levels=[...new Set(items.map(p=>Math.round(p.lo[2]*1000)))].sort((a,b)=>a-b);
      const offsets=new Map(levels.map((z,i)=>[z,i*o.span/Math.max(16,levels.length*2)]));
      let left=bed?0:Infinity,right=bed?o.width:-Infinity,top=bed?-o.length:Infinity,bottom=bed?0:-Infinity;
      const batches=items.map(p=>{
        const pts=new Float32Array(p.v.length),v=p.v;
        const rise=explode?offsets.get(Math.round(p.lo[2]*1000)):0;
        for(let i=0;i<v.length;i+=3){
          const x=v[i],y=v[i+1],z=v[i+2]+rise,d=x*s-y*c;
          const u=pts[i]=bed?x+p.shift[0]:x*c+y*s,t=pts[i+1]=bed?-y-p.shift[1]:d*b-z*k;
          pts[i+2]=bed?z:d*k+z*b;
          if(!bed){left=Math.min(left,u);right=Math.max(right,u);top=Math.min(top,t);bottom=Math.max(bottom,t);}
        }
        return {p,pts};
      });
      const scale=.9*Math.min(w/(right-left),h/(bottom-top))*(bed?1:view.zoom);
      if(!Number.isFinite(scale)||scale<=0)throw Error("Cannot fit preview. Check the component bounds.");
      const ox=w/2-scale*(left+right)/2+(bed?0:view.x*1.5),oy=h/2-scale*(top+bottom)/2+(bed?0:view.y*1.5);
      if(bed){
        ctx.fillStyle="white";ctx.fillRect(ox,oy-o.length*scale,o.width*scale,o.length*scale);
        ctx.strokeStyle="#89949f";ctx.strokeRect(ox,oy-o.length*scale,o.width*scale,o.length*scale);
        pix.data.set(ctx.getImageData(0,0,w,h).data);
      }
      let painted=0;
      for(const {p,pts:q} of batches){
        const f=p.f,base=p.rgb||palette[p.role]||palette.terrain;
        for(let i=0;i<q.length;i+=3){q[i]=q[i]*scale+ox;q[i+1]=q[i+1]*scale+oy;}
        for(let i=0;i<f.length;i+=3){
          const u=f[i]*3,v=f[i+1]*3,r=f[i+2]*3;
          const x=q[u],y=q[u+1],ax=q[v]-x,ay=q[v+1]-y,bx=q[r]-x,by=q[r+1]-y,area=ax*by-ay*bx;
          if(!(area<0))continue;
          const shade=.69+.31*p.normals[i+2]+.16*p.normals[i]-.12*p.normals[i+1];
          const x0=Math.max(0,Math.floor(Math.min(x,q[v],q[r]))),x1=Math.min(w,Math.ceil(Math.max(x,q[v],q[r])));
          const y0=Math.max(0,Math.floor(Math.min(y,q[v+1],q[r+1]))),y1=Math.min(h,Math.ceil(Math.max(y,q[v+1],q[r+1])));
          for(let j=y0;j<y1;j++)for(let l=x0;l<x1;l++){
            const dx=l+.5-x,dy=j+.5-y,m=(dx*by-dy*bx)/area,n=(ax*dy-ay*dx)/area;
            if(m<0||n<0||m+n>1)continue;
            const d=q[u+2]*(1-m-n)+m*q[v+2]+n*q[r+2],at=j*w+l;
            if(depth[at]>=d)continue;
            depth[at]=d;painted++;
            for(let chan=0;chan<3;chan++)pix.data[at*4+chan]=base[chan]*shade;
            pix.data[at*4+3]=255;
          }
        }
      }
      ctx.putImageData(pix,0,0);
      canvas.dataset.pixels=painted;
      canvas.dataset.triangles=items.reduce((n,p)=>n+p.f.length/3,0);
      if(!painted)throw Error("No visible triangles. Fit the view or inspect a single part.");
    }

    function setupPrinting(method,leaveLaser,returnLaser){
      const el=k=>document.getElementById("print-"+k),root=el("studio"),laser=method.closest(".studio"),card=laser.closest("dialog");
      const session=printSession(),fields=[];
      const each=(selector,fn)=>root.querySelectorAll(selector).forEach(fn);
      const msg=t=>el("message").textContent=t;
      let o,job,step=0,mode="assembly",id,page=1,run=0,busy=false,timer,frame,drag;
      const home=()=>({yaw:45,pitch:32,zoom:1,x:0,y:0}),camera=home(),canvas=el("canvas");
      const redrawSoon=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(redraw);};
      const fit=()=>{Object.assign(camera,{zoom:1,x:0,y:0});redrawSoon();};
      el("fit").onclick=fit;
      el("reset").onclick=()=>{Object.assign(camera,home());redrawSoon();};
      canvas.oncontextmenu=e=>e.preventDefault();
      canvas.onpointerdown=e=>{
        if(!job||mode==="bed")return;
        drag={x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button!==0};canvas.setPointerCapture(e.pointerId);
      };
      canvas.onlostpointercapture=()=>drag=null;
      canvas.onpointermove=e=>{
        if(!drag)return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
        if(drag.pan){camera.x+=dx;camera.y+=dy;}
        else{camera.yaw+=dx*.5;camera.pitch=Math.min(89,Math.max(-85,camera.pitch+dy*.4));}
        redrawSoon();
      };
      canvas.addEventListener("wheel",e=>{
        if(!job||mode==="bed")return;
        e.preventDefault();camera.zoom=Math.max(.2,Math.min(24,camera.zoom*Math.exp(-e.deltaY*.0015)));redrawSoon();
      },{passive:false});
      function field(box,key,label,items,visible=()=>true){
        const wrap=document.createElement("label"),n=document.createElement(items?"select":"input");
        const type=typeof printDefaults[key];n.id="print-"+key;
        if(items)for(const [v,t] of Object.entries(items))n.add(new Option(t,v));
        else if(type==="number"){n.type="number";n.step="any";if(key==="scale")n.setAttribute("list","fab-scales");}
        else if(type==="boolean")n.type="checkbox";
        else{n.maxLength=60;n.setAttribute("list","print-stock");}
        if(type==="boolean"){wrap.className="chk-row";wrap.append(n,label);}
        else{wrap.className="col";wrap.append(label,n);}
        box.append(wrap);
        fields.push({n,key,wrap,visible,type});
        n.oninput=()=>{
          o[key]=type==="number"?Number(n.value):type==="boolean"?n.checked:n.value;
          sync();
          if(key.endsWith("Stock")&&job&&!busy){
            const token=run,material=n.value.trim();
            if(!material){queue();return;}
            clearTimeout(timer);
            busy=true;gate();el("status").textContent="Repacking materials…";
            session.stock(key,material).then(next=>{
              if(run!==token)return;
              job.beds=next.beds;job.report=next.report;
              job.parts.forEach((p,i)=>Object.assign(p,next.report.parts[i]));
              page=Math.min(page,job.beds.length)||1;
              el("accept").checked=false;metrics();show(mode);
            }).catch(e=>{if(run===token){clear();msg(e.message);}})
              .finally(()=>{if(run===token){busy=false;gate();}});
            return;
          }
          queue();
        };
      }
      const m=el("model"),v=el("volume"),t=el("tiles").querySelector("div"),regular=()=>o.method==="print";
      field(m,"scale","Scale (1 to)",null,regular);
      field(m,"ground","Ground",{flat:"Flat",dem:"Loaded terrain"},regular);
      field(m,"foundation","Foundation (mm)",null,regular);
      field(m,"water","Water",{off:"Flush",recess:"Recess",insert:"Recess + insert"},regular);
      field(m,"depth","Water drop (mm)",null,()=>regular()&&o.water!=="off");
      field(m,"buildings","Buildings",{integrated:"Integrated",separate:"Separate",omit:"Omit"});
      const tracks=()=>state.layers.some(l=>l.visible&&l.kind==="rail"&&l.primitives.some(p=>!p.referenceOnly&&!p.bridge));
      field(m,"tracks","Rail relief",{integrated:"Integrated",separate:"Separate",omit:"Off"},tracks);
      field(m,"trackHeight","Relief (mm)",null,()=>tracks()&&o.tracks!=="omit");
      field(m,"bridges","Print bridge decks");
      field(m,"deck","Deck (mm)",null,()=>o.bridges);
      field(t,"rows","Rows");field(t,"cols","Columns");
      field(t,"keys","Alignment keys",null,()=>o.rows*o.cols>1);
      for(const [key,title] of Object.entries({width:"Bed width",length:"Bed height (Y)",height:"Build height (Z)",spacing:"Spacing",minimum:"Min. feature",clearance:"Fit clearance"}))
        field(v,key,title,null,()=>key!=="clearance"||regular()&&(o.water==="insert"||o.keys&&o.cols*o.rows>1));
      for(const [role,name] of Object.entries({terrain:"Terrain",building:"Buildings",bridge:"Bridge decks",rail:"Tracks",water:"Inserts"}))
        field(el("materials"),role+"Stock",name,null,()=>({terrain:regular(),building:o.buildings==="separate"||!regular()&&o.buildings!=="omit",bridge:o.bridges,rail:tracks()&&(o.tracks==="separate"||!regular()&&o.tracks!=="omit"),water:regular()&&o.water==="insert"})[role]);
      const button=(list,title,active,fn)=>{
        const b=document.createElement("button");b.textContent=title;b.setAttribute("aria-pressed",active);b.onclick=fn;list.append(b);
      };
      const summary=(root,text,cls="")=>{
        const p=document.createElement("p");p.textContent=text;p.className=cls;root.append(p);
      };
      function sync(){
        const hybrid=o.method==="hybrid";
        if(!o.parts||typeof o.parts!=="object"||Array.isArray(o.parts))o.parts={};
        el("tiles").hidden=hybrid;el("hybrid").hidden=!hybrid;
        el("tracks").options[0].disabled=hybrid;
        if(hybrid&&o.tracks==="integrated")el("tracks").value="separate";
        el("buildings").options[0].disabled=hybrid;
        if(hybrid&&o.buildings==="integrated")el("buildings").value="separate";
        for(const f of fields)f.wrap.hidden=!f.visible();
        state.printSettings=structuredClone(o);
      }
      function clear(){
        run++;clearTimeout(timer);session.close();job=null;busy=false;
        el("accept").checked=false;el("metrics").textContent="";el("status").textContent="";
        el("caption").textContent="";canvas.width=1;canvas.dataset.pixels="0";canvas.dataset.triangles="0";
        el("pick").replaceChildren();el("build").textContent="Build preview";
        for(const k of ["list","beds","summary"])el(k).replaceChildren();
        gate();
      }
      function queue(){clear();msg("Updating print geometry…");timer=setTimeout(build,600);}
      function enter(value){
        if(value==="laser"){leave();return;}
        if(root.hidden&&!leaveLaser()){method.value="laser";return;}
        laser.hidden=true;root.hidden=false;el("method").value=value;
        o=structuredClone({...printDefaults,...state.printSettings,method:value});
        for(const {n,key,type} of fields)if(type==="boolean")n.checked=o[key];else n.value=o[key];
        el("search").value="";el("batch").checked=false;mode="assembly";fit();sync();queue();stage(0);
      }
      function leave(){
        clear();root.hidden=true;laser.hidden=false;method.value="laser";
        if(card.open)returnLaser();
      }
      method.onchange=()=>enter(method.value);
      el("method").onchange=()=>enter(el("method").value);
      card.addEventListener("close",()=>{if(!root.hidden)leave();});
      el("close").onclick=()=>card.close();
      function gate(){
        const valid=!!job&&!busy,blocked=!valid||job.report.errors.length||job.report.warnings.length&&!el("accept").checked;
        each("[data-print-format]",b=>b.disabled=!!blocked);
        each("[data-print-step]",b=>b.disabled=+b.dataset.printStep>0&&!valid);
        each("[data-pview]",b=>b.disabled=!valid||b.dataset.pview==="bed"&&!job.beds.length);
        el("build").disabled=busy&&!!job;el("continue").disabled=!valid;el("assign").disabled=!valid;el("report").disabled=!valid;
        el("review").hidden=!job?.report.warnings.length;
      }
      function stage(i){
        step=i;
        each("[data-print-pane]",n=>n.hidden=+n.dataset.printPane!==step);
        each("[data-print-step]",b=>b.setAttribute("aria-pressed",+b.dataset.printStep===i));
        el("controls").scrollTop=0;el("continue").hidden=i===3;
        el("continue").textContent="Next · "+["Parts","Beds","Export"][i]+" →";
        if(job)show(i===1?"part":i===2&&job.beds.length?"bed":i===3?"part":"assembly");
      }
      each("[data-print-step]",b=>b.onclick=()=>stage(+b.dataset.printStep));
      el("continue").onclick=()=>stage(step+1);
      function redraw(){
        if(!job||root.hidden)return;
        const items=mode==="part"?job.parts.filter(p=>p.id===id):mode==="bed"?job.parts.filter(p=>p.bed===page):job.parts;
        try{
          const parts=["assembly","explode"].includes(mode)?[...(job.context||[]),...items]:items;
          drawPrintPreview(canvas,parts,mode==="bed",{...job.report.options,span:job.report.span},camera,mode==="explode");
          msg("");
        }catch(e){canvas.width=1;msg("Preview unavailable · "+e.message);}
      }
      new ResizeObserver(redraw).observe(el("canvas").parentElement);
      function filteredParts(){
        const q=el("search").value.toLowerCase(),order=el("order").value;
        return job.parts.filter(p=>(p.id+" "+p.material+" "+p.role+" bed "+p.bed).toLowerCase().includes(q))
          .sort((a,b)=>order==="bed"?a.bed-b.bed:String(a[order]).localeCompare(String(b[order]),undefined,{numeric:true}));
      }
      function listParts(){
        if(!job)return;
        const list=el("list");
        list.replaceChildren();
        for(const p of filteredParts())
          button(list,p.id+" · "+p.material,p.id===id,()=>{id=p.id;show("part");});
      }
      el("order").onchange=el("search").oninput=listParts;
      function show(view){
        if(!job)return;
        if(view!==mode||view==="part")fit();mode=view;const pick=el("pick"),bed=view==="bed",p=job.parts.find(p=>p.id===id);
        const opts=job.report.options;
        pick.parentElement.hidden=["assembly","explode"].includes(view);
        pick.replaceChildren();
        if(bed)for(const b of job.beds)pick.add(new Option("Bed "+b.id+" · "+b.material,b.id));
        else for(const p of job.parts)pick.add(new Option(p.id+" · "+p.material,p.id));
        pick.value=bed?page:id;
        el("prev").disabled=pick.selectedIndex<=0;el("next").disabled=pick.selectedIndex>=pick.length-1;
        el("nav").hidden=bed;el("material").value=p.material;
        el("selected").textContent=p.id+" · local origin";
        el("caption").textContent=bed?opts.width+" × "+opts.length+" mm · top view":view==="part"?
          p.size.map(x=>+x.toFixed(3)).join(" × ")+" mm · "+p.checks.triangles+" faces · "+(p.bed?"Bed "+p.bed:"No fit"):
          (o.method==="hybrid"?"Laser stack + printed components":"Level massing roofs");
        if(!bed)el("caption").textContent+=" · Drag to orbit, Shift-drag to pan, scroll to zoom";
        each("[data-pview]",b=>b.setAttribute("aria-pressed",b.dataset.pview===view));
        listParts();el("beds").replaceChildren();
        for(const b of job.beds)button(el("beds"),"Bed "+b.id+" · "+b.material+" ("+b.items.length+")",page===b.id,()=>{page=b.id;show("bed");});
        if(!job.beds.length)summary(el("beds"),"No parts fit this build volume. Adjust the scale, tiles or printer.");
        redraw();
      }
      el("rotate").onclick=()=>{camera.yaw+=90;redraw();};
      el("pick").onchange=e=>{if(mode==="bed")page=+e.target.value;else id=e.target.value;show(mode);};
      for(const [k,d] of [["prev",-1],["next",1]])el(k).onclick=()=>{const pick=el("pick");pick.selectedIndex+=d;pick.dispatchEvent(new Event("change"));};
      each("[data-pview]",b=>b.onclick=()=>show(b.dataset.pview));
      el("assign").onclick=async()=>{
        if(!job||busy)return;
        const material=el("material").value.trim();
        if(!material){el("status").textContent="Enter a material name.";return;}
        const token=run,picked=id;
        const ids=el("batch").checked?filteredParts().map(p=>p.id):[picked];
        if(!ids.length){el("status").textContent="No matching parts.";return;}
        busy=true;gate();el("status").textContent="Updating print beds…";
        try{
          const packed=await session.assign(ids,material);
          if(run!==token)return;
          for(const key of ids)o.parts[key]={...o.parts[key],material};el("batch").checked=false;sync();job.beds=packed.beds;job.report=packed.report;
          job.parts.forEach((p,i)=>Object.assign(p,packed.report.parts[i]));
          page=job.parts.find(p=>p.id===picked).bed||1;
          el("accept").checked=false;metrics();show("part");
        }catch(e){if(run===token)el("status").textContent=e.message;}
        finally{if(run===token){busy=false;gate();}}

      };
      function metrics(){
        const r=job.report;
        el("metrics").textContent="1:"+r.options.scale+" · "+(+r.span.toFixed(3))+" mm site · "+job.parts.length+(job.parts.length===1?" part · ":" parts · ")+job.beds.length+(job.beds.length===1?" bed":" beds");
        el("status").textContent=r.errors.length+(r.errors.length===1?" error":" errors")+" · "+r.warnings.length+(r.warnings.length===1?" warning":" warnings");
      }
      async function build(keep){
        const previous=id,bedPage=page;
        clear();const token=run;
        busy=true;el("build").textContent="Cancel";msg("Preparing model…");
        try{
          const next=await session.run({...o,tracks:tracks()?el("tracks").value:"omit",buildings:el("buildings").value},state.fabrication,t=>msg(t));
          if(token!==run)return;
          job=next;page=Math.min(bedPage,job.beds.length)||1;id=job.parts.find(p=>p.id===(keep||previous))?.id||job.parts[0].id;
          const r=job.report;
          msg("");metrics();
          const summaryBox=el("summary");
          summary(summaryBox,job.parts.length+(job.parts.length===1?" closed mesh · ":" closed meshes · ")+r.checkedPairs+" intersection candidates · "+r.collisions+" overlaps");
          for(const e of r.errors)summary(summaryBox,e,"error-note");
          for(const w of r.warnings)summary(summaryBox,w);
          summary(summaryBox,"Check orientation, supports and minimum walls with your slicer. No physical fit guarantee.","hint");
          show(step===2&&job.beds.length?"bed":step===1?"part":mode==="bed"&&!job.beds.length?"assembly":mode);
        }catch(e){if(token===run){msg(e.message);el("status").textContent="Review print settings";stage(0);}}
        finally{if(token===run){busy=false;el("build").textContent="Build preview";gate();}}
      }
      el("build").onclick=()=>{if(busy){clear();stage(0);msg("Cancelled. Settings retained.");}else build();};
      el("accept").onchange=gate;
      el("report").onclick=()=>downloadBlob(JSON.stringify(job.report,null,2),sanitizeFilenameBase()+"_Print.json","application/json");
      each("[data-print-format]",b=>b.onclick=async()=>{
        if(busy||!job||b.disabled)return;
        const fmt=b.dataset.printFormat,token=run;
        const selected=id;busy=true;gate();el("status").textContent="Encoding "+fmt.toUpperCase()+"…";
        try{
          const bytes=await session.file(fmt,id);
          if(run===token){downloadBlob(bytes,sanitizeFilenameBase()+"_"+(["stl","obj"].includes(fmt)?selected:"Print")+"."+fmt);el("status").textContent="Download prepared";}
        }catch(e){if(run===token)el("status").textContent=e.message;}
        finally{if(run===token){busy=false;gate();}}
      });
    }
