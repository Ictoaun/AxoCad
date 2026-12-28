    const fabricationPresets={
      minimal:{mode:"flat",scale:1000,stock:1,base:0},
      urban:{mode:"flat",scale:1000,stock:1,base:3,relief:{road:-1,footpath:-1,parking:-1},bridges:true},
      river:{mode:"flat",scale:2500,stock:1,base:3,depth:4,bed:3,bank:"both",treatment:"insert",insertStock:1,
        relief:{road:-1,footpath:-1},bridges:true},
      terrain:{mode:"auto",stock:2,scale:2500,tile:"auto"}
    };
    const bankPresets={
      natural:["both",2,2,1,1,3],steep:["above",2,1,.5,.5,0],shallow:["both",3,3,2,2,4],
      canal:["none",1,1,0,0,0]
    };
    function setupWorkshop(){
      const el=id=>document.getElementById("fab-"+id),card=el("card"),result=el("result"),status=el("status");
      const session=fabricationSession(),container=el("settings");
      let job=null,signature="",draft,busy=false,serial=0;
      const key=()=>JSON.stringify([state.geoLat,state.geoLon,state.siteRadiusM,state.docName,state.siteClipShape,
        state.terrain.heightsM,state.terrain.sourceLabel,state.dataSources,state.siteEvidence,cachedContours,presentationLayers().map(l=>[l.kind,l.visible,l.primitives])]);
      const controls=[];
      let destination=container;
      function group(title,note="",open=false){
        const block=document.createElement("details"),grid=document.createElement("div");
        block.open=open;
        if(title){
          const summary=document.createElement("summary");summary.textContent=title;block.append(summary);
          block.className="fold";destination.append(block);
        }
        grid.className="grid-2";(title?block:destination).append(grid);
        if(note){const p=document.createElement("p");p.className="hint";p.textContent=note;block.insertBefore(p,grid);}
        return grid;
      }
      function field(grid,k,label,options=null,show=null,wide=false){
        const wrap=document.createElement("label"),node=document.createElement(options?"select":"input");
        const value=fabDefaults[k],check=typeof value==="boolean"||k.startsWith("floor-");
        wrap.className=(check?"chk-row":"col")+(wide?" wide":"");
        node.id="fab-"+k;
        if(options)for(const [v,t] of Object.entries(options))node.add(new Option(t,v));
        else if(check)node.type="checkbox";
        else if(typeof value==="string")node.type="text";
        else {node.type="number";node.step="any";if(["stock","base","scale","deck","buildingStock","frameStock","insertStock"].includes(k))node.setAttribute("list","fab-"+(k==="scale"?"scales":"stocks"));}
        if(check)wrap.append(node,label);else wrap.append(label,node);
        grid.append(wrap);controls.push({wrap,node,k,show,check,number:!check&&typeof value!=="string"&&!k.startsWith("pen")});
        return node;
      }
      const fields=(g,rows,show)=>{for(const [k,label] of Object.entries(rows))field(g,k,label,null,show);};
      let g=group();
      field(g,"mode","Terrain",{flat:"Flat ground",auto:"Follow terrain · stock thickness",count:"Choose layer count",interval:"Contour interval",levels:"Select elevations",custom:"Custom ply stack"},null,true);
      fields(g,{scale:"Scale (1 to)",span:"Site width (mm)",stock:"Layer thickness (mm)",base:"Base (mm) · 0 off"});

      field(g,"count","Terrain layers",null,d=>d.mode==="count");
      field(g,"interval","Interval · m",null,d=>d.mode==="interval");
      field(g,"levels","Levels · metres, ascending",null,d=>d.mode==="levels",true).placeholder="0, 2, 5, 8";
      field(g,"plies","Ply mm · bottom to top",null,d=>d.mode==="custom",true).placeholder="1, 2, 1";
      field(g,"datum","Datum · m",null,d=>d.mode!=="flat").placeholder="Site minimum";
      field(g,"vertical","Vertical factor",null,d=>["auto","custom"].includes(d.mode));
      const estimate=document.createElement("p");estimate.className="hint";estimate.id="fab-estimate";
      container.append(estimate);
      g=group("Foundation & extra layers","The base supports the model. Extra depth adds stock below flat ground.");
      fields(g,{baseCount:"Base plates"},d=>d.base>0);
      fields(g,{reserve:"Extra depth (mm)"},d=>d.mode==="flat");
      g=group("Surface treatments","Engrave and score only touch exposed stock. Cut removes one local ply. A recess removes whole plies until it reaches the depth. Check actual depths before cutting.");
      fields(g,{contours:"DEM contours"});
      for(const [k,title] of Object.entries({road:"Roads",footpath:"Paths",rail:"Rails",parking:"Car parks",plaza:"Plaza",green:"Green Space",beach:"Beach"})){
        const row=document.createElement("div");
        row.className="fab-treatment wide";
        g.append(row);
        field(row,"action-"+k,title,{engrave:"Engrave",score:"Score",cut:"Cut one ply",recess:"Recess",insert:"Separate insert",part:"Raised component",raise:"Raised plies",ignore:"Ignore"});
        const input=field(row,"offset-"+k,"Depth / stock (mm)",null,d=>["raise","recess","insert","part"].includes(d.actions[k]));
        input.min=0;input.setAttribute("list","fab-stocks");
        field(row,"floor-"+k,"Trace "+title.toLowerCase()+" floor",null,d=>["cut","recess"].includes(d.actions[k]));
      }

      field(g,"inlayGap","Insert clearance per side (mm)",null,d=>d.treatment==="insert"||Object.values(d.actions).includes("insert"),true);
      g=group("Water & bank profile","Depths in mm are physical design choices. The shoreline stays mapped. Below-water offsets are illustrative. A clear insert reveals lower steps.");
      const pocket=d=>["insert","recess"].includes(d.treatment);
      field(g,"treatment","Water",{engrave:"Engrave",score:"Score",flush:"Ignore",cut:"Cut one ply",recess:"Recess",insert:"Recess + insert",open:"Open to base"});
      field(g,"depth","Surface drop (mm)",null,pocket);
      field(g,"bankPreset","Bank preset",{custom:"Custom",natural:"Natural river",steep:"Steep bank",shallow:"Shallow",canal:"Canal"},pocket);
      field(g,"bank","Steps",{none:"Vertical",above:"Above water",below:"Below water",both:"Both"},pocket);
      fields(g,{upper:"Upper steps",upperWidth:"Run per step"},d=>pocket(d)&&["both","above"].includes(d.bank));
      fields(g,{lower:"Lower steps",lowerWidth:"Run per step"},d=>pocket(d)&&["both","below"].includes(d.bank));
      fields(g,{bed:"Extra bed depth",bankLines:"Trace contours"},pocket);
      fields(g,{insertStock:"Insert · 0 = ply",transparent:"Clear insert"},d=>d.treatment==="insert");
      field(g,"floor-water","Trace water floor",null,d=>["recess","open","cut"].includes(d.treatment));

      field(g,"cutBase","Cut base at shoreline",null,d=>d.base>0&&["recess","open","cut"].includes(d.treatment),true);
      g=group("Buildings & bridges","Dimensions in mm. Bridge designs represent the mapped span. Dry fit supports and trim to bearing height. Block mode schedules full-height blanks.");
      field(g,"buildings","Buildings",{engrave:"Engrave",score:"Score",cut:"Cut sockets",parts:"One ply",blocks:"Block blanks",stacked:"Stacked massing",omit:"Omit"});
      fields(g,{buildingStock:"Building ply"},d=>["stacked","parts"].includes(d.buildings));
      field(g,"floor-building","Trace socket floor",null,d=>d.buildings==="cut");
      field(g,"buildingGuide","Trace seats",null,d=>["parts","blocks","stacked"].includes(d.buildings));
      field(g,"bridges","Bridge parts");
      const bridge=d=>d.bridges;
      field(g,"bridgeStyle","Detail",{deck:"Flat deck",beam:"Beam",arch:"Arch",truss:"Truss",parapet:"Parapets",piers:"Piers / abutments"},bridge);
      fields(g,{deck:"Deck ply"},bridge);
      field(g,"rail","Side height",null,d=>bridge(d)&&!["deck","piers"].includes(d.bridgeStyle));
      field(g,"pier","Pier stock",null,d=>bridge(d)&&d.bridgeStyle==="piers");
      destination=el("stock-settings");
      g=group();
      fields(g,{width:"Sheet width (mm)",length:"Sheet height (mm)"});
      g=group("Tiles & framing","Dimensions in mm. Seams divide the site at the original scale. Shifts move the grid east and north and can create partial tiles. Auto shift checks buildings and decks on unshifted axes. An external frame adds to the finished size.");
      field(g,"tile","Subdivision",{off:"Single site",auto:"Fit stock",grid:"Rows / columns",size:"Tile size"});
      const tiled=d=>d.tile!=="off";
      fields(g,{tileWidth:"Width",tileLength:"Length"},d=>d.tile==="size");
      fields(g,{rows:"Rows",cols:"Columns"},d=>d.tile==="grid");
      fields(g,{seamX:"Shift east",seamY:"Shift north",stagger:"Stagger"},tiled);
      field(g,"avoidSeams","Avoid splits · auto shift",null,d=>d.tile==="grid",true);
      field(g,"jointGap","Joint gap",null,tiled);
      field(g,"joint","Seams",{straight:"Straight",tabs:"Tab & slot",lock:"Dovetail"},tiled);
      field(g,"tab","Tab depth",null,d=>tiled(d)&&d.joint!=="straight");
      field(g,"frame","Perimeter",{off:"No frame",site:"Site frame",tiles:"Tile frames"});
      fields(g,{border:"Border width",frameStock:"Frame ply",frameCount:"Frame layers",gap:"Inside gap"},d=>d.frame!=="off");
      g=group("Stock & nesting","All dimensions in mm. Sheet sizes are per material. Kerf is the measured full cut width. Use zero when your cutter compensates. Plate settings appear after calculation.");
      fields(g,{spacing:"Part spacing",margin:"Edge margin",kerf:"Kerf",tolerance:"Min. detail",toleranceStock:"Ply variation ±"});
      field(g,"rotation","Grain / rotation",{0:"Lock",90:"Quarter turns",180:"Half turns"});
      field(g,"nest","Priority",{waste:"Sheet count",offcut:"Save offcut",travel:"Short travel",assembly:"Assembly order",grid:"Unoptimised"});
      field(g,"reuse","Use cutouts",null,d=>d.nest!=="grid");
      g=group("Registration & pens","Dimensions in mm. Pilots are concealed under the next layer. Registration traces and assembly markers use separate operations.");
      fields(g,{pin:"Pilot Ø · 0 off",pinGap:"Hole clearance",registration:"Placement",annotations:"Layout marks"});
      fabOps.forEach((op,i)=>{
        field(g,"pen"+i,op,{1:"Red",2:"Yellow",3:"Green",4:"Cyan",5:"Blue",6:"Magenta",7:"Black"});
        field(g,"weight"+i,"Weight · mm",{5:".05",9:".09",13:".13",18:".18",25:".25"});
      });
      field(el("package-options"),"includeDWG","Include compatible DWG sheets",null,null,true);
      const presets={
        minimal:"One flat site with engraved outlines. Add a base or recesses below.",
        urban:"Roads, paths and parking sit 1 mm below the ground. Footprints are engraved.",
        river:"Flat ground with a 4 mm water recess, stepped banks, a clear insert and separate bridges.",
        terrain:"Use the loaded elevations and fit the model onto your stock.",
        custom:"Model dimensions are in millimetres. Scale and site width adjust together."
      };
      const read=()=>{
        for(const {k,node,check,number} of controls){
          if(k==="span")continue;
          if(k.startsWith("action-"))draft.actions[k.slice(7)]=node.value;
          else if(k.startsWith("offset-")){
            const name=k.slice(7),op=draft.actions[name];
            if(["insert","recess","part","raise"].includes(op))draft.relief[name]=Math.max(0,+node.value)*(["recess","insert"].includes(op)?-1:1);
            else delete draft.relief[name];
          }
          else if(k.startsWith("floor-"))draft.floors[k.slice(6)]=node.checked;
          else if(k.startsWith("pen"))draft.colours[+k.at(-1)]=+node.value;
          else if(k.startsWith("weight"))draft.weights[+k.at(-1)]=+node.value;
          else if(k==="bankPreset")continue;
          else draft[k]=check?node.checked:number?(k==="datum"&&!node.value?null:+node.value):node.value;
        }
      };
      function synchronise(target){
        const o=draft;
        el("description").textContent=presets[el("preset").value];
        el("preset").querySelector('[value="custom"]').disabled=true;
        for(const {wrap,show} of controls)wrap.hidden=!!show&&!show(o);
        el("preset").title="Choosing a preset replaces the current settings.";
        el("stock").disabled=o.mode==="custom";
        el("pinGap").parentElement.hidden=!o.pin;
        el("stagger").parentElement.hidden=o.tile==="off"||o.frame==="tiles";
        const span=96000*getMetersPerSlab()/o.scale;
        if(target!==el("span"))el("span").value=Number.isFinite(span)?+span.toFixed(5):"";
        const t=state.terrain,dem=t.heightsM?.length;
        const info=o.mode==="flat"?"Keep terrain flat and adjust roads or water below.":!dem?"Load elevations in Analysis → Terrain or choose Flat ground.":
          "DEM "+t.minM.toFixed(2)+" to "+t.maxM.toFixed(2)+" m. "+(o.mode==="count"?"About "+((t.maxM-(o.datum??t.minM))/o.count).toFixed(2)+" m per level.":o.mode==="auto"?(o.stock*o.scale/1000/o.vertical).toFixed(3)+" m per default ply.":"Review vertical scale after calculation.");
        el("estimate").textContent=info+(o.mode!=="flat"&&o.treatment==="insert"?" Terrain insert tops sit one insert thickness above the cut floor.":"");
        const materials=[...new Set([...Object.values(fabMaterials).map(v=>v[0]),...Object.keys(o.library)])];
        el("materials").replaceChildren(...materials.map(v=>new Option(v,v)));
        state.fabrication=structuredClone(o);
      }
      let timer,step="model",lastView="plan",tablePage=0;
      function stop(){
        clearPending();clearTimeout(timer);el("depths").hidden=true;serial++;if(busy)session.close();busy=false;job=null;
        el("build").textContent="Update preview";result.hidden=true;status.textContent="";el("edit-area").hidden=true;
        el("empty").hidden=false;el("metrics").replaceChildren();
        el("table").replaceChildren();el("stock-list").replaceChildren();
        el("wait").hidden=step!=="plates"&&step!=="export";el("checks").hidden=true;
        el("next").disabled=true;card.removeAttribute("aria-busy");
        status.removeAttribute("data-state");el("table").hidden=false;
      }
      function set(o,preset="custom"){
        stop();draft=structuredClone({...fabDefaults,...o});
        try{draft.library={...JSON.parse(localStorage.getItem("axo-materials")||"{}"),...draft.library};}catch{}
        for(const {k,node,check} of controls){
          if(k==="span")continue;
          if(k.startsWith("action-")){
            const name=k.slice(7),v=draft.relief[name];
            node.value=draft.actions[name]??(v<0?"recess":v>0?"raise":draft.marks[name]===false||!draft.engrave?"ignore":"engrave");
            draft.actions[name]=node.value;
          }
          else if(k.startsWith("offset-"))node.value=Math.abs(draft.relief[k.slice(7)]||draft.partStock?.[k.slice(7)]||draft.stock);
          else if(k.startsWith("floor-"))node.checked=!!draft.floors[k.slice(6)];
          else if(k.startsWith("pen"))node.value=draft.colours[+k.at(-1)];
          else if(k.startsWith("weight"))node.value=draft.weights[+k.at(-1)]||draft.weight;
          else if(check)node.checked=draft[k];else node.value=draft[k]??(k==="bankPreset"?"custom":"");
        }
        draft.engrave=true;
        if(!draft.waterLine&&["score","engrave"].includes(draft.treatment))draft.treatment=el("treatment").value="flush";
        draft.waterLine=true;
        el("preset").value=preset;
        tablePage=0;lastView="plan";
        for(const m of managers){m.filter.value="";m.order.selectedIndex=0;m.scope.selectedIndex=0;}
        synchronise();queuePreview();
      }
      function queuePreview(){
        clearTimeout(timer);
        if(!card.open)return;
        const missing=draft.mode!=="flat"&&!state.terrain.heightsM?.length;
        el("empty").querySelector("p").textContent=missing?"Choose Flat ground or load elevations under Analysis → Terrain.":"Updating the physical model…";
        if(missing){status.textContent="No elevations loaded";return;}
        timer=setTimeout(()=>build(lastView),450);
      }
      container.oninput=el("stock-settings").oninput=e=>{
        stop();el("preset").value="custom";
        if(e.target===el("span"))el("scale").value=96000*getMetersPerSlab()/+el("span").value;
        if(e.target.id.startsWith("fab-action-")){
          const k=e.target.id.slice(11);
          if(!draft.relief[k])el("offset-"+k).value=+el("stock").value;
        }
        if(e.target===el("bankPreset")){
          const arr=bankPresets[e.target.value];
          if(arr)["bank","upper","lower","upperWidth","lowerWidth","bed"].forEach((k,i)=>el(k).value=arr[i]);
        }else el("bankPreset").value="custom";
        read();synchronise(e.target);queuePreview();
      };
      el("reset").onclick=()=>set(fabricationPresets.minimal,"minimal");
      el("preset").onchange=e=>{if(e.target.value!=="custom")set(fabricationPresets[e.target.value],e.target.value);};
      el("save").onclick=()=>downloadBlob(JSON.stringify(draft,null,2),sanitizeFilenameBase()+"_Fabrication.json","application/json");
      el("load").onclick=()=>el("file").click();
      function restore(value){
        try{
          if(!value)return set(fabricationPresets.minimal,"minimal");
          const d={...fabDefaults,...value};
          checkFabricationInput(activeFabricationOptions(d));
          for(const k of ["sheetStock","marks","materials","overrides","adjust","library","relief"])if(!d[k]||typeof d[k]!=="object")throw Error();
          if(!Array.isArray(d.colours)||!Array.isArray(d.weights))throw Error();
          set(d);
        }catch{set(fabricationPresets.minimal,"minimal");status.textContent="Invalid fabrication settings. Defaults restored.";}
      }
      el("file").onchange=async e=>{
        try{restore(JSON.parse(await e.target.files[0].text()));}catch{status.textContent="Cannot read configuration.";}
        e.target.value="";
      };
      document.addEventListener("site-project-loaded",()=>restore(state.fabrication));
      el("includeDWG").onchange=()=>{
        draft.includeDWG=el("includeDWG").checked;
        synchronise();if(job)job.o.includeDWG=draft.includeDWG;
      };
      const launch=()=>{
        if(card.open)return;
        el("site").textContent=state.docName||"Current site";
        card.showModal();synchronise();setStep("model");
        if(!job||key()!==signature){stop();queuePreview();}
      };
      el("open").onclick=launch;
      document.getElementById("btn-studio").onclick=launch;
      el("close").onclick=()=>{
        if(pending.size){status.textContent="Apply or undo your edits to close.";return;}
        card.close();
      };
      card.addEventListener("cancel",e=>{if(pending.size){e.preventDefault();el("close").click();}});
      card.addEventListener("close",()=>{
        clearTimeout(timer);if(busy)stop();
        session.close();
        // Recreate the worker with current geometry when the studio reopens.
        job=null;hidden.clear();
        el("options").querySelectorAll("input").forEach(c=>c.checked=true);
      });
      const selection=()=>job&&[...job.sheets,...job.tiles,...job.layouts].find(s=>s.id===el("select").value);
      const hidden=new Set();
      for(const k of [...fabOps.slice(0,4),...Object.keys(fabMaterials)]){
        const label=document.createElement("label"),c=document.createElement("input");
        c.type="checkbox";c.checked=true;label.className="chk-row";label.append(c,k);el("options").append(label);
        c.onchange=()=>{if(c.checked)hidden.delete(k);else hidden.add(k);preview();};
      }
      function gate(){
        if(!job)return;
        const s=selection(),block=busy||job.report.errors.length||job.report.warnings.length&&!el("accept").checked;
        el("target").textContent=s?"Selected · "+(s.name||s.id)+" · mm":"All uncut plate layouts · DXF or DWG. Select a layer or sheet under the preview for SVG.";
        for(const b of card.querySelectorAll("[data-fab]"))b.disabled=b.dataset.fab!=="json"&&(block||(!s&&b.dataset.fab==="svg"));
      }
      function preview(){
        if(!job)return;
        const id=el("select").value,s=selection();
        el("edit-area").hidden=true;
        lastView=id;
        el("view").innerHTML=fabricationPreview(job,id,hidden,+el("section").value);
        zoom.reset();
        el("slice").hidden=!["section","water"].includes(id);
        el("visibility").hidden=["water","section"].includes(id);
        for(const label of el("options").children){
          const k=label.textContent.trim();
          label.hidden=s?!fabOps.includes(k):k==="Cut";
        }
        el("edit").hidden=!s;
        for(const button of card.querySelectorAll("[data-view]"))button.setAttribute("aria-pressed",button.dataset.view===id);
        for(const row of card.querySelectorAll("[data-item]"))row.setAttribute("aria-pressed",row.dataset.item===id);
        el("edit").disabled=!s;
        el("edit").textContent=s?.items?"Stock":"Details";
        el("caption").textContent=s?(s.name||s.id)+" · "+s.material+" · "+s.thickness+" mm · "+s.width+" × "+s.length+" stock"+(s.items?" · "+(s.area*100/s.width/s.length).toFixed(1)+"% used":" · z "+s.bottom+" mm"+(s.z!=null?" · "+s.z.toFixed(2)+" m DEM":"")):
          ({water:"Water profile · adjust the section position to cross a river or lake.",section:"Section at physical scale · south to north.",explode:"Exploded view · vertical spacing is for clarity.",plan:"Assembled model · visible site layers at 1:"+job.o.scale})[id];
        if(s)el("caption").textContent+=" · "+fabOps.slice(0,4).map(k=>[k,s.paths.filter(p=>p.layer===k).length]).filter(([,n])=>n).map(([k,n])=>k+" "+n).join(" / ");
        updateArrows();gate();
      }
      el("section").oninput=preview;
      el("accept").onchange=gate;
      el("select").onchange=preview;
      el("large").onclick=()=>{
        const svg=el("view").querySelector("svg").cloneNode(true);
        svg.style.transform="";el("dialog").querySelector("div").replaceChildren(svg);el("dialog").showModal();
      };
      el("edit").onclick=()=>{
        const box=el("edit-area"),s=selection();if(!s)return;
        if(!box.hidden){box.hidden=true;return;}
        box.hidden=false;
        const plate=s.tile?job.sheets.find(p=>p.id===s.parent):s;
        editPlate(box,plate.original?job.sheets.find(p=>p.id===plate.original):plate,draft,()=>{
          el("preset").value="custom";synchronise();build(s.id,s.items?.[0]?.id);
        });
        box.scrollIntoView({block:"nearest"});
      };
      const build=async(reselect="plan",piece=null)=>{
        if(busy){
          stop();status.textContent="Cancelled. Settings kept.";
          el("empty").querySelector("p").textContent="Use Update preview to try again.";return;
        }
        stop();const run=serial;
        busy=true;card.setAttribute("aria-busy","true");
        el("empty").querySelector("p").textContent="Calculating the model…";
        el("build").textContent="Cancel";
        try{
          signature=key();const output=await session.run(draft,signature,t=>status.textContent=t);
          if(run!==serial)return;
          if(key()!==signature)throw Error("Site changed. Recalculate.");
          job=output;
          const r=job.report,p=r.packing;
          busy=false;
          presentReport(r,p);
          el("accept").checked=false;el("review").hidden=!r.warnings.length;
          const select=el("select");select.replaceChildren(new Option("Assembled model","plan"),new Option("Exploded assembly","explode"),new Option("Section · physical depth","section"),new Option("Water section","water"));
          for(const [title,group] of [["Plates & parts",job.sheets],["Tiles",job.tiles],["Cutting sheets",job.layouts]]){
            if(!group.length)continue;
            const opts=document.createElement("optgroup");opts.label=title;
            for(const s of group)opts.append(new Option((s.number?s.number+" · ":"")+(s.tile?s.id:s.name||s.id)+" · "+s.thickness+" mm",s.id));
            select.append(opts);
          }
          select.value=piece?job.layouts.find(p=>p.items.some(i=>i.id===piece))?.id:reselect;
          if(!select.value)select.value=step==="sheets"&&job.layouts.length?job.layouts[0].id:"plan";
          result.hidden=false;el("empty").hidden=true;el("checks").hidden=false;el("wait").hidden=true;
          el("next").disabled=false;drawTable();drawStock();preview();
        }catch(e){
          if(run!==serial)return;
          stop();status.textContent="Check settings";status.dataset.state="error";
          el("empty").querySelector("p").textContent=e.message;
        }finally{if(run===serial){busy=false;el("build").textContent="Update preview";card.removeAttribute("aria-busy");}}
      };
      const zoom=previewZoom(el);
      const steps=["model","plates","sheets","export"];
      const pending=new Map();
      function choose(id){
        if(!job||pending.size)return;
        el("select").value=id;preview();
      }
      function setStep(name){
        if(pending.size){status.textContent="Apply the layer edits or undo them first.";return;}
        step=name;
        for(const btn of card.querySelectorAll("[data-step]"))btn.setAttribute("aria-pressed",btn.dataset.step===step);
        for(const pane of card.querySelectorAll("[data-stage]"))pane.hidden=pane.dataset.stage!==step;
        el("edit-area").hidden=true;el("visibility").open=false;
        el("controls").scrollTop=0;
        el("next").hidden=step==="export";
        el("next").textContent="Next · "+({model:"Layers",plates:"Sheets",sheets:"Export"})[step]+" →";
        el("wait").hidden=!!job||!["plates","export"].includes(step);
        if(!job)return;
        if(step==="sheets"&&job.layouts.length)choose((stock.list()[0]||job.layouts[0]).id);
        if(step==="plates"&&(!selection()||selection().items))choose("explode");
        if(step==="model"&&selection())choose("plan");
      }
      el("next").onclick=()=>setStep(steps[steps.indexOf(step)+1]);
      for(const btn of card.querySelectorAll("[data-step]"))btn.onclick=()=>setStep(btn.dataset.step);
      for(const btn of card.querySelectorAll("[data-view]"))btn.onclick=()=>choose(btn.dataset.view);
      el("build").onclick=()=>pending.size?applyTable():build(lastView);
      const add=(parent,tag,text,cls)=>{
        const node=document.createElement(tag);node.textContent=text;
        if(cls)node.className=cls;parent.append(node);return node;
      };
      function presentReport(r,p){
        const mm=n=>+n.toFixed(2);
        const metrics=el("metrics");metrics.replaceChildren();
        for(const [title,value] of [
          ["Overall · mm",r.framedMm.map(mm).join(" × ")+" × "+mm(r.assembledHeightMm)],
          ["Terrain layers",r.terrainLayers],["Sheets",p.sheets+(p.complete?"":"*")],
          ["Stock used",p.utilisation.toFixed(1)+"%"]]){
          const tile=add(metrics,"div","");add(tile,"small",title);add(tile,"strong",value);
        }
        const blocked=r.errors.length,notice=r.warnings.length;
        status.dataset.state=blocked?"error":notice?"warn":"ok";
        status.textContent=blocked?blocked+(blocked===1?" error":" errors")+" · Review in Export":notice?notice+(notice===1?" warning":" warnings")+" · Review in Export":"Checks complete";
        el("issues").textContent=blocked+(blocked===1?" error":" errors")+" · "+notice+(notice===1?" warning":" warnings");
        const notes=el("notes");notes.replaceChildren();
        for(const msg of r.errors)add(notes,"p",msg,"error-note");
        if(!p.complete)add(notes,"p","Incomplete layout. Increase stock size or tile oversized parts before cutting.","error-note");
        const list=add(notes,"ul","");
        for(const message of r.warnings)add(list,"li",message);
        add(notes,"p",r.paths+" paths checked · Site "+r.modelMm.map(mm).join(" × ")+" mm","hint");
        const rows=el("depths");rows.replaceChildren();
        if(r.verticalFactors.length)add(rows,"p","Vertical factor · "+r.verticalFactors.map(v=>mm(v)+"×").join(" / "));
        for(const d of r.depths){
          const name=({rail:"Rails",road:"Roads",footpath:"Paths",parking:"Car parks",plaza:"Plaza",green:"Green space",beach:"Beach",water:"Water"})[d.key]||d.key;
          add(rows,"p",name+" · "+mm(d.min)+(d.max!==d.min?" to "+mm(d.max):"")+" mm"+
            (d.requested==="one ply"?" (one ply)":d.min!==d.requested||d.max!==d.requested?" (requested "+d.requested+" mm)":""));
        }
        rows.hidden=!rows.childElementCount;
      }
      function clearPending(){
        pending.clear();for(const m of managers)m.disable(false);el("select").disabled=false;el("edit").disabled=false;
        for(const btn of card.querySelectorAll("[data-step],[data-view],#fab-next"))btn.disabled=false;
      }
      function applyTable(){
        if(!job)return;
        for(const {material,thickness} of pending.values()){
          if(!material.value.trim()||!(+thickness.value>0)){
            (!material.value.trim()?material:thickness).focus();
            status.textContent="Enter a material and positive thickness.";return;
          }
        }
        for(const [id,{material,thickness,s}] of pending){
          const next={...draft.overrides[id]};
          if(material.value.trim()!==s.material)next.material=material.value.trim();
          if(!thickness.disabled&&+thickness.value!==s.thickness)next.thickness=+thickness.value;
          draft.overrides[id]=next;
          clearSheetAssignments(draft,id);
        }
        clearPending();el("preset").value="custom";synchronise();build(lastView);
      }
      // Searching or changing the view never starts a geometry calculation.
      function manager(key,items,draw){
        const tools=add(el(key+"-tools"),"div","","studio-filter");
        const filter=add(tools,"input",""),order=add(tools,"select",""),scope=add(tools,"select","");
        filter.type="search";filter.id="fab-"+key+"-filter";
        filter.placeholder=key==="sheet"?"Sheet, material or part":"Find a layer or part";
        filter.setAttribute("aria-label",filter.placeholder);order.setAttribute("aria-label","Sort "+key+"s");
        scope.setAttribute("aria-label","Show "+key+" group");
        for(const [k,v] of Object.entries({number:"Number ↑",reverse:"Number ↓",material:"Material",thickness:"Thickness"}))order.add(new Option(v,k));
        scope.add(new Option("Show all",""));
        if(key==="plate")for(const [k,v] of Object.entries({layers:"Stack",parts:"Components",...Object.fromEntries(Object.keys(fabMaterials).map(k=>[k,k]))}))scope.add(new Option(v,k));
        for(const op of fabOps.slice(0,4))scope.add(new Option(op,op));
        function list(){
          const q=filter.value.trim().toLowerCase(),g=scope.value;
          const rows=items().filter(s=>{
            const layer=["Terrain","Foundation","Frame"].includes(s.role);
            if(g&&!(fabOps.includes(g)?s.paths.some(p=>p.layer===g):g==="layers"?layer:g==="parts"?!layer:s.role===g))return false;
            return !q||[s.id,s.name,s.number,s.material,s.role,s.thickness,...(s.items||[]).map(p=>p.id)].join(" ").toLowerCase().includes(q);
          });
          if(order.value==="reverse")rows.reverse();
          if(order.value==="material")rows.sort((a,b)=>a.material.localeCompare(b.material));
          if(order.value==="thickness")rows.sort((a,b)=>a.thickness-b.thickness);
          return rows;
        }
        filter.oninput=scope.onchange=order.onchange=()=>{
          if(!job)return;
          tablePage=0;draw();const rows=list();
          if(rows.length)choose(rows[0].id);else updateArrows();
        };
        return {filter,order,scope,list,disable:v=>[filter,order,scope].forEach(n=>n.disabled=v)};
      }
      const plates=manager("plate",()=>job.sheets,drawTable),stock=manager("sheet",()=>job.layouts,drawStock);
      const managers=[plates,stock];
      function adjacent(){
        const s=selection(),list=s?.items?stock.list():s?.tile?job.tiles:plates.list();
        return {list,index:list.indexOf(s)};
      }
      function updateArrows(){
        const {list,index}=adjacent();
        for(const [k,d] of [["prev-item",-1],["next-item",1]]){
          const b=el(k);b.hidden=index<0;b.disabled=pending.size>0||!list[index+d];
          b.onclick=()=>{const item=list[index+d];if(!item)return;
            if(!item.items&&!item.tile){tablePage=Math.floor((index+d)/32);drawTable();}
            choose(item.id);};
        }
      }
      function drawTable(){
        const root=el("table");root.replaceChildren();
        const pager=add(root,"div","","studio-heading"),size=32,rows=plates.list(),total=rows.length;
        tablePage=Math.min(tablePage,Math.max(0,Math.ceil(total/size)-1));
        const first=size*tablePage;
        add(pager,"strong",total+(total===1?" item":" items"));
        if(total>size){
          const actions=add(pager,"div","","row");
          for(const [title,delta] of [["Previous",-1],["Next",1]]){
            const btn=add(actions,"button",title);
            btn.disabled=delta<0?!tablePage:first+size>=total;
            btn.onclick=()=>{if(!pending.size){tablePage+=delta;drawTable();}};
          }
        }
        const grid=add(root,"div","","plate-grid");
        for(const column of ["Part","Material","mm"])add(grid,"small",column);
        for(const s of rows.slice(first,first+size)){
          const name=add(grid,"button",String(s.number).padStart(2,"0")+"  "+s.name);
          name.dataset.item=s.id;name.title=s.name+" · "+s.bottom+" mm above base";
          name.style.setProperty("--material",s.colour);name.onclick=()=>choose(s.id);
          const edit=(type,v,title)=>{
            const input=add(grid,"input","");input.type=type;input.value=v;
            input.setAttribute("aria-label",s.id+" "+title);input.title=s.name+" · "+title;return input;
          };
          const material=edit("text",s.material,"material"),thickness=edit("number",s.thickness,"thickness");
          material.setAttribute("list","fab-materials");thickness.step="any";thickness.min="0.001";
          if(s.original||s.split||s.role==="Terrain"&&draft.mode==="custom"){
            thickness.disabled=true;thickness.title=s.split?"Change total thickness in Details":"Edit the custom thickness list in Model";
          }
          material.disabled=!!s.original;
          material.oninput=thickness.oninput=()=>{
            pending.set(s.id,{material,thickness,s});for(const m of managers)m.disable(true);updateArrows();
            el("edit-area").hidden=true;
            for(const b of card.querySelectorAll("[data-step],[data-view],#fab-select,#fab-edit,#fab-next"))b.disabled=true;
            status.textContent="Layer edits pending";el("build").textContent="Apply changes";undo.hidden=false;
          };
        }
        const undo=add(root,"button","Undo layer edits","ghost");undo.hidden=true;
        undo.onclick=()=>{clearPending();drawTable();preview();presentReport(job.report,job.report.packing);el("build").textContent="Update preview";};
      }
      function drawStock(){
        const root=el("stock-list"),r=job.report,p=r.packing;
        root.replaceChildren();
        add(root,"h4",p.sheets+(p.sheets===1?" sheet":" sheets")+(r.tileCount?" · "+r.tileCount+" tile profiles":""));
        if(Object.keys(draft.sheetStock).length){
          const reset=add(root,"button","Reset sheet assignments");
          reset.onclick=()=>{draft.sheetStock={};synchronise();build(lastView);};
        }
        if(!p.complete)add(root,"p","Some parts exceed stock size. Try Fit stock under Tiles & framing.","error-note");
        add(root,"p","Simple layout "+p.baseline+" sheets · "+(p.wasteMm2/1e6).toFixed(3)+" m² waste","hint");
        if(job.o.avoidSeams&&job.o.tile==="grid")add(root,"p","Seam shift E / N · "+r.seamShiftMm.map(v=>+v.toFixed(2)).join(" / ")+" mm","hint");
        for(const m of r.material)add(root,"p",m.material+" · "+m.thicknessMm+" mm · "+m.sheets+" sheets","stock-detail");
        if(job.layouts.length){
          const list=add(root,"div","","sheet-buttons");
          for(const page of stock.list()){
            const b=add(list,"button",page.id.replace("Stock_","")+" · "+page.material+" · "+page.thickness+" mm · "+(100*page.area/page.width/page.length).toFixed(0)+"%");
            b.dataset.item=page.id;b.title=page.material;b.onclick=()=>choose(page.id);
          }
          if(!list.childElementCount)add(root,"p","No matching sheets.","hint");
        }
      }

      for(const btn of card.querySelectorAll("[data-fab]"))btn.onclick=async()=>{
        try{
          if(!job||key()!==signature){stop();throw Error("Site changed. Recalculate material layers.");}
          const format=btn.dataset.fab,base=sanitizeFilenameBase(),file=base+"_1-"+job.o.scale;
          if(format==="json")return downloadBlob(JSON.stringify(job.report,null,2),file+"_Checks.json","application/json");
          if(job.report.errors.length||job.report.warnings.length&&!el("accept").checked)throw Error("Review the geometry checks first.");
          if(format==="zip"){
            btn.disabled=true;btn.textContent="Preparing package…";
            busy=true;gate();const run=serial,caption=status.textContent;
            el("build").textContent="Cancel package";
            try{
              const extra={},skipped=[];
              if(job.o.includeDWG){
                for(const s of job.layouts){
                  if(run!==serial)return;
                  status.textContent="Writing "+s.id+" DWG…";
                  if(s.paths.some(p=>p.points.length>1800)){skipped.push(s.id+" long profile. Use DXF.");continue;}
                  try{extra["Layouts/"+s.id+".dwg"]=await encodeDWG(s);}
                  catch(e){skipped.push(s.id+" "+e.message);}
                }
                if(skipped.length)extra["DWG_Exceptions.txt"]=AxoZip.strToU8(skipped.join("\n"));
              }
              if(run!==serial)return;
              const bytes=await session.pack(base,extra,t=>status.textContent=t,{includeDWG:job.o.includeDWG});
              if(run!==serial)return;
              status.textContent=caption+(skipped.length?"\n"+skipped.length+" DWGs omitted. See DWG_Exceptions.txt.":"");
              downloadBlob(bytes,file+"_Fabrication.zip","application/zip");
            }finally{
              btn.textContent="Download package · ZIP";
              if(run===serial){busy=false;el("build").textContent="Update preview";if(job)gate();}
            }
            return;
          }
          const data=selection()||combinedDrawing(job);
          downloadBlob(format==="dwg"?await encodeDWG(data):format==="svg"?profileSVG(data,job.span):planDXF(data),file+"_"+data.id+"."+format);
        }catch(e){status.textContent=e.message;}
      };
      setupPrinting(el("method"),()=>{
        if(pending.size||busy&&job){status.textContent="Finish the current edits or package first.";return false;}
        stop();session.close();return true;
      },()=>{setStep("model");queuePreview();});
      restore(state.fabrication);
      document.getElementById("geo-check").onclick=()=>{
        const report=geographicalReport();
        document.getElementById("geo-summary").textContent=report.summary;
        downloadBlob(JSON.stringify(report,null,2),sanitizeFilenameBase()+"_Geography.json","application/json");
      };
      const cadReport=document.getElementById("cad-report");
      document.getElementById("cad-check").onclick=async()=>{
        cadReport.textContent="Checking full-resolution geometry…";await new Promise(r=>setTimeout(r,30));
        try{
          const m=masterSite(),plan=checkCAD(cadPlan(false,m)),model=checkCAD(cadModel(m));
          const report={plan,model,dwgPlanEntities:dwgProfiles(cadPlan(false,m)).length,sourceCounts:m.sourceCounts,reference:m.reference,credits:m.credits,spanM:m.span,scale:"1:1",grid:state.terrain.gridSize};
          cadReport.textContent=[plan.units,plan.counts.paths+" paths",model.counts.faces+" faces",...new Set([...plan.errors,...model.errors,...plan.warnings,...model.warnings])].join(" · ");
          downloadBlob(JSON.stringify(report,null,2),sanitizeFilenameBase()+"_CAD.json","application/json");
        }catch(e){cadReport.textContent=e.message;}
      };
    }

    function clearSheetAssignments(o,id){
      for(const key of Object.keys(o.sheetStock))if(key===id||key.startsWith(id+"_R")||key.startsWith(id+"_Ply_"))delete o.sheetStock[key];
    }
    function editPlate(box,s,o,apply){
      box.replaceChildren();box.className="grid-2";
      const entries={};
      function control(k,title,v,opts=null){
        const label=document.createElement("label"),input=document.createElement(opts?"select":"input");
        label.className=typeof v==="boolean"?"chk-row":"col";
        if(opts)for(const [key,t] of Object.entries(opts))input.add(new Option(t,key));
        else input.type=typeof v==="boolean"?"checkbox":typeof v==="number"?"number":k==="colour"?"color":"text";
        if(input.type==="number")input.step="any";
        if(input.type==="checkbox"){input.checked=v;label.append(input,title);}
        else{input.value=v;label.append(title,input);}
        entries[k]=input;box.append(label);return input;
      }
      function button(label,fn){
        const b=document.createElement("button");b.textContent=label;b.onclick=fn;box.append(b);
      }
      if(s.items){
        const material=control("material","Sheet material",s.material);
        material.setAttribute("list","fab-materials");
        const colour=control("colour","Colour",s.colour),width=control("width","Width (mm)",s.width),length=control("length","Height (mm)",s.length);
        const info=document.createElement("p");info.className="hint wide";box.append(info);
        info.textContent="Repack these "+s.items.length+" pieces. Thickness ("+s.thickness+" mm) and kerf stay with the layer. Check both for your stock.";
        material.onchange=()=>{
          const record=o.library[material.value];
          if(record){width.value=record.width;length.value=record.length;colour.value=record.colour;}
        };
        button("Apply stock",()=>{
          if(!material.value.trim()||!(+width.value>0&&+length.value>0)){info.textContent="Enter a material and positive dimensions.";return;}
          const inset=2*(o.margin+s.kerf);
          if(s.items.some(({box})=>box[2]-box[0]+inset>+width.value+1e-6||box[3]-box[1]+inset>+length.value+1e-6)){
            info.textContent="A part exceeds this stock at its current rotation. Adjust layer stock or tiling first.";return;
          }
          for(const p of s.items)o.sheetStock[p.id]={key:p.stockKey,material:material.value.trim(),colour:colour.value,width:+width.value,length:+length.value};
          apply();
        });
        button("Use layer stock",()=>{for(const p of s.items)delete o.sheetStock[p.id];apply();});
        const id=control("part","Part",s.items[0].id,Object.fromEntries(s.items.map(p=>[p.id,p.id])));
        const x=control("x","East (mm)",0),y=control("y","North (mm)",0);
        id.onchange=()=>{[x.value,y.value]=o.adjust[id.value]||[0,0];};id.onchange();
        button("Apply & check",()=>{o.adjust[id.value]=[+x.value,+y.value];apply();});return;
      }
      control("name","Plate "+s.number,s.split?s.name.replace(/ · 1\/\d+$/,""):s.name);
      const material=control("material","Material",s.material);
      const list=document.getElementById("fab-materials");
      list.replaceChildren(...[...new Set([...Object.values(fabMaterials).map(v=>v[0]),...Object.keys(o.library)])].map(v=>new Option(v,v)));
      material.setAttribute("list",list.id);
      for(const [k,t] of Object.entries({thickness:"Thickness (mm)",colour:"Colour",width:"Stock width (mm)",length:"Stock height (mm)",kerf:"Kerf (mm)",
        engrave:"Engrave",register:"Register",tiled:"Tile this plate"}))control(k,t,s[k]);
      control("rotation","Rotation",s.rotation,{0:"Locked",90:"Quarter turns",180:"Half turns"});
      if(["Terrain","Foundation"].includes(s.role)){
        control("split","Equal plies",s.split||1);
        entries.thickness.value=s.fullThickness||s.thickness;
      }
      if(s.role==="Terrain"&&o.mode==="custom")entries.thickness.disabled=true;
      material.onchange=()=>{
        const record=Object.hasOwn(o.library,material.value)?o.library[material.value]:null;
        if(record)for(const [key,value] of Object.entries(record))if(entries[key]&&!entries[key].disabled)entries[key].value=value;
      };
      const collect=()=>{
        const result={};
        for(const [k,c] of Object.entries(entries))result[k]=c.type==="checkbox"?c.checked:c.type==="number"||k==="rotation"?+c.value:c.value.trim();
        return result;
      };
      const note=document.createElement("p");note.className="small-note wide";
      note.textContent="Equal plies divide total thickness. Set 1 to recombine. Tile edits affect the parent plate. Bulk changes preserve overrides.";box.append(note);
      const update=kind=>{
        const data=collect();
        if((data.split!==undefined&&(!Number.isSafeInteger(data.split)||data.split<1))||!data.material||!data.name||![data.thickness,data.width,data.length].every(v=>v>0)||data.kerf<0){note.textContent="Check the name, stock and kerf.";return;}
        if(kind!=="library")clearSheetAssignments(o,s.id);
        if(kind==="one")o.overrides[s.id]=data;
        else if(kind==="library"){
          const {colour,width,length,kerf,rotation,thickness}=data;
          o.library[data.material]={colour,width,length,kerf,rotation,thickness};
          try{localStorage.setItem("axo-materials",JSON.stringify(o.library));}catch{}
          note.textContent="Saved in this configuration. Choose the material by name to reuse it.";return;
        }else if(kind==="bulk"){
          const {material,colour,width,length,kerf,rotation,thickness}=data;
          o.materials[s.role]={material,colour,width,length,kerf,rotation,thickness};
        }else delete o.overrides[s.id];
        apply();
      };
      button("Apply to plate",()=>update("one"));button("All · "+s.role,()=>update("bulk"));
      button("Save material",()=>update("library"));button("Clear override",()=>update("reset"));
    }

    function previewZoom(el){
      const view=el("view");
      let scale=1,x=0,y=0,drag;
      function paint(){
        const svg=view.querySelector("svg");if(!svg)return;
        const bound=(p,s)=>clamp(p,-s*(scale-1)/2,s*(scale-1)/2);
        x=bound(x,view.clientWidth);y=bound(y,view.clientHeight);
        svg.style.transform="translate("+x+"px,"+y+"px) scale("+scale+")";
        view.classList.toggle("zoomed",scale>1);
        el("fit").textContent=scale===1?"Fit":Math.round(scale*100)+"%";
      }
      const zoom=factor=>{scale=clamp(scale*factor,1,12);paint();};
      el("in").onclick=()=>zoom(1.4);el("out").onclick=()=>zoom(1/1.4);
      const reset=()=>{scale=1;x=y=0;drag=null;paint();};
      el("fit").onclick=reset;
      view.onpointerdown=e=>{
        if(scale<=1)return;drag=[e.clientX-x,e.clientY-y];view.setPointerCapture(e.pointerId);
      };
      view.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];paint();}};
      view.onlostpointercapture=()=>{drag=null;};
      return {reset};
    }
