    // Draw only the checked mesh, using the saved build plate transforms.
    function drawPrintPreview(canvas,items,bed,o,rotation){
      const width=canvas.width=Math.max(1,Math.round(canvas.clientWidth*1.5));
      const height=canvas.height=Math.max(1,Math.round(canvas.clientHeight*1.5));
      const pen=canvas.getContext("2d");
      if(!items.length)return;
      const a=(45+rotation)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      let x0=bed?0:Infinity,y0=bed?-o.length:Infinity,x1=bed?o.width:-Infinity,y1=bed?0:-Infinity;
      const faces=[],colours={terrain:[208,202,180],building:[231,232,228],bridge:[179,152,115],water:[115,186,216]};
      for(const p of items){
        const v=p.v,f=p.f,pts=new Float32Array(v.length);
        for(let i=0;i<v.length;i+=3){
          const x=v[i],y=v[i+1],z=v[i+2],d=x*s-y*c;
          pts[i]=bed?x+p.shift[0]:x*c+y*s;pts[i+1]=bed?-y-p.shift[1]:d*.5-z*.8660254;pts[i+2]=bed?z:d*.8660254+z*.5;
          if(!bed){x0=Math.min(x0,pts[i]);x1=Math.max(x1,pts[i]);y0=Math.min(y0,pts[i+1]);y1=Math.max(y1,pts[i+1]);}
        }
        for(let i=0;i<f.length;i+=3){
          const u=f[i]*3,v=f[i+1]*3,w=f[i+2]*3;
          if((pts[v]-pts[u])*(pts[w+1]-pts[u+1])>=(pts[w]-pts[u])*(pts[v+1]-pts[u+1]))continue;
          const k=.78+.22*p.normals[i+2]+.11*p.normals[i]-.09*p.normals[i+1];
          const rgb=colours[p.role].map(q=>Math.round(q*k));
          faces.push({pts,u,v,w,d:pts[u+2]+pts[v+2]+pts[w+2],ink:"rgb("+rgb.join(",")+")"});
        }
      }
      const scale=.9*Math.min(width/(x1-x0),height/(y1-y0));
      pen.translate(width/2,height/2);pen.scale(scale,scale);pen.translate(-(x1+x0)/2,-(y1+y0)/2);
      if(bed){pen.fillStyle="#fff";pen.fillRect(0,-o.length,o.width,o.length);pen.strokeStyle="#9ca8ae";pen.lineWidth=2/scale;pen.strokeRect(0,-o.length,o.width,o.length);}
      pen.lineWidth=.75/scale;pen.lineJoin="round";
      for(const {pts,u,v,w,ink} of faces.sort((a,b)=>a.d-b.d)){
        pen.beginPath();pen.moveTo(pts[u],pts[u+1]);pen.lineTo(pts[v],pts[v+1]);pen.lineTo(pts[w],pts[w+1]);pen.closePath();
        pen.fillStyle=pen.strokeStyle=ink;pen.fill();pen.stroke();
      }
    }

    function setupPrinting(method,leaveLaser,returnLaser){
      const el=k=>document.getElementById("print-"+k),root=el("studio"),laser=method.closest(".studio"),card=laser.closest("dialog");
      const session=printSession(),fields=[];
      const each=(selector,fn)=>root.querySelectorAll(selector).forEach(fn);
      const msg=t=>el("message").textContent=t;
      let o,job,step=0,mode="assembly",id,page=1,run=0,busy=false,rotation=0,timer;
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
          sync();queue();
        };
      }
      const m=el("model"),v=el("volume"),t=el("tiles").querySelector("div"),regular=()=>o.method==="print";
      field(m,"scale","Scale (1 to)",null,regular);
      field(m,"ground","Ground",{flat:"Flat",dem:"Loaded terrain"},regular);
      field(m,"foundation","Foundation (mm)",null,regular);
      field(m,"water","Water",{off:"Flush",recess:"Recess",insert:"Recess + insert"},regular);
      field(m,"depth","Water drop (mm)",null,()=>regular()&&o.water!=="off");
      field(m,"buildings","Buildings",{integrated:"Integrated",separate:"Separate",omit:"Omit"});
      field(m,"bridges","Print bridge decks");
      field(m,"deck","Deck (mm)",null,()=>o.bridges);
      field(t,"rows","Rows");field(t,"cols","Columns");
      field(t,"keys","Alignment keys",null,()=>o.rows*o.cols>1);
      for(const [key,title] of Object.entries({width:"Bed width",length:"Bed height (Y)",height:"Build height (Z)",spacing:"Spacing",minimum:"Min. feature",clearance:"Fit clearance"}))
        field(v,key,title,null,()=>key!=="clearance"||regular()&&(o.water==="insert"||o.keys&&o.cols*o.rows>1));
      for(const [role,name] of Object.entries({terrain:"Terrain",building:"Buildings",bridge:"Bridge decks",water:"Inserts"}))
        field(el("materials"),role+"Stock",name,null,()=>({terrain:regular(),building:o.buildings==="separate",bridge:o.bridges,water:regular()&&o.water==="insert"})[role]);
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
        el("buildings").options[0].disabled=hybrid;
        if(hybrid&&o.buildings==="integrated"){o.buildings="separate";el("buildings").value="separate";}
        for(const f of fields)f.wrap.hidden=!f.visible();
        state.printSettings=structuredClone(o);
      }
      function clear(){
        run++;clearTimeout(timer);session.close();job=null;busy=false;
        el("accept").checked=false;el("metrics").textContent="";el("status").textContent="";
        el("caption").textContent="";el("canvas").width=1;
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
        el("search").value="";sync();queue();stage(0);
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
        drawPrintPreview(el("canvas"),items,mode==="bed",job.report.options,rotation);
      }
      new ResizeObserver(redraw).observe(el("canvas").parentElement);
      function listParts(){
        if(!job)return;
        const q=el("search").value.toLowerCase(),list=el("list");
        list.replaceChildren();
        for(const p of job.parts)if((p.id+" "+p.material).toLowerCase().includes(q))
          button(list,p.id+" · "+p.material,p.id===id,()=>{id=p.id;show("part");});
      }
      el("search").oninput=listParts;
      function show(view){
        if(!job)return;
        mode=view;const pick=el("pick"),bed=view==="bed",p=job.parts.find(p=>p.id===id);
        const opts=job.report.options;
        pick.parentElement.hidden=view==="assembly";
        pick.replaceChildren();
        if(bed)for(const b of job.beds)pick.add(new Option("Bed "+b.id+" · "+b.material,b.id));
        else for(const p of job.parts)pick.add(new Option(p.id+" · "+p.material,p.id));
        pick.value=bed?page:id;
        el("prev").disabled=pick.selectedIndex<=0;el("next").disabled=pick.selectedIndex>=pick.length-1;
        el("rotate").hidden=bed;el("material").value=p.material;
        el("selected").textContent=p.id+" · local origin";
        el("caption").textContent=bed?opts.width+" × "+opts.length+" mm · top view":view==="part"?
          p.size.map(x=>+x.toFixed(3)).join(" × ")+" mm · "+p.checks.triangles+" faces · "+(p.bed?"Bed "+p.bed:"No fit"):
          (o.method==="hybrid"?"Printed parts in place · inspect laser layers in Laser cutting":"Site assembly · level massing roofs");
        each("[data-pview]",b=>b.setAttribute("aria-pressed",b.dataset.pview===view));
        listParts();el("beds").replaceChildren();
        for(const b of job.beds)button(el("beds"),"Bed "+b.id+" · "+b.material+" ("+b.items.length+")",page===b.id,()=>{page=b.id;show("bed");});
        if(!job.beds.length)summary(el("beds"),"No parts fit this build volume. Adjust the scale, tiles or printer.");
        redraw();
      }
      el("rotate").onclick=()=>{rotation=(rotation+90)%360;redraw();};
      el("pick").onchange=e=>{if(mode==="bed")page=+e.target.value;else id=e.target.value;show(mode);};
      for(const [k,d] of [["prev",-1],["next",1]])el(k).onclick=()=>{const pick=el("pick");pick.selectedIndex+=d;pick.dispatchEvent(new Event("change"));};
      each("[data-pview]",b=>b.onclick=()=>show(b.dataset.pview));
      el("assign").onclick=async()=>{
        if(!job||busy)return;
        const material=el("material").value.trim();
        if(!material){el("status").textContent="Enter a material name.";return;}
        const token=run,picked=id;
        busy=true;gate();el("status").textContent="Updating print beds…";
        try{
          const packed=await session.assign(picked,material);
          if(run!==token)return;
          o.parts[picked]={material};sync();job.beds=packed.beds;job.report=packed.report;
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
        clear();const token=run;
        busy=true;el("build").textContent="Cancel";msg("Preparing model…");
        try{
          const next=await session.run(o,state.fabrication,t=>msg(t));
          if(token!==run)return;
          job=next;page=1;id=job.parts.find(p=>p.id===keep)?.id||job.parts[0].id;
          const r=job.report;
          msg("");metrics();
          const summaryBox=el("summary");
          summary(summaryBox,job.parts.length+(job.parts.length===1?" closed mesh · ":" closed meshes · ")+r.checkedPairs+" intersection candidates · "+r.collisions+" overlaps");
          for(const e of r.errors)summary(summaryBox,e,"error-note");
          for(const w of r.warnings)summary(summaryBox,w);
          summary(summaryBox,"Check orientation, supports and minimum walls with your slicer. No physical fit guarantee.","hint");
          show(step===1?"part":"assembly");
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
