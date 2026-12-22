    const fabricationPresets={
      minimal:{mode:"flat",scale:1000,stock:1,base:0},
      urban:{mode:"flat",scale:1000,stock:1,base:3,relief:{road:-1,footpath:-1,parking:-1},bridges:true},
      river:{mode:"flat",scale:2500,stock:1,base:3,depth:4,bed:3,bank:"both",treatment:"insert",insertStock:1,
        relief:{road:-1,footpath:-1},bridges:true,width:800,length:600},
      terrain:{mode:"auto",stock:2,scale:2500,tile:"auto"},
      exhibition:{mode:"count",count:6,stock:2,base:3,frame:"site",scale:2500,tile:"grid",registration:true}
    };
    const bankPresets={
      natural:["both",2,2,1,1,3],steep:["above",2,1,.5,.5,0],shallow:["both",3,3,2,2,4],
      canal:["none",1,1,0,0,0],wall:["none",1,1,0,0,0],lake:["below",1,2,1,2,3],
      coast:["both",2,3,1,2,4],beach:["both",3,3,3,3,4]
    };
    function setupWorkshop(){
      const el=id=>document.getElementById("fab-"+id),card=el("card"),result=el("result"),status=el("status");
      const session=fabricationSession(),container=el("settings");
      let job=null,signature="",draft,busy=false,serial=0;
      const key=()=>JSON.stringify([state.geoLat,state.geoLon,state.siteRadiusM,state.docName,state.siteClipShape,
        state.terrain.heightsM,state.terrain.sourceLabel,state.dataSources,cachedContours,presentationLayers().map(l=>[l.kind,l.visible,l.primitives])]);
      const controls=[],sections=[];
      function group(title,note="",open=false){
        const block=document.createElement("details"),grid=document.createElement("div");
        block.open=open;
        if(title){
          const summary=document.createElement("summary");summary.textContent=title;block.append(summary);
          container.append(block);sections.push(block);
        }
        grid.className="grid-2";(title?block:container).append(grid);
        if(note){const p=document.createElement("p");p.className="small-note";p.textContent=note;block.append(p);}
        return grid;
      }
      function field(grid,k,label,options=null,show=null,wide=false){
        const wrap=document.createElement("label"),node=document.createElement(options?"select":"input");
        const value=fabDefaults[k],check=typeof value==="boolean";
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
      field(g,"mode","Terrain",{flat:"Flat · no DEM",auto:"Stock · true scale",count:"Choose layer count",interval:"Contour interval",levels:"Select elevations",custom:"Custom ply stack"},null,true);
      fields(g,{scale:"Scale 1 : ",span:"Model span",stock:"Default ply",base:"Base · 0 off"});
      fields(g,{baseCount:"Base plates"},d=>d.base>0);
      fields(g,{reserve:"Extra depth"},d=>d.mode==="flat");
      field(g,"count","Terrain layers",null,d=>d.mode==="count");
      field(g,"interval","Interval · m",null,d=>d.mode==="interval");
      field(g,"levels","Levels · metres, ascending",null,d=>d.mode==="levels",true).placeholder="0, 2, 5, 8";
      field(g,"plies","Thicknesses · bottom to top",null,d=>d.mode==="custom",true).placeholder="1, 2, 1";
      field(g,"datum","Datum · m",null,d=>d.mode!=="flat").placeholder="Site minimum";
      field(g,"vertical","Vertical factor",null,d=>["auto","custom"].includes(d.mode));
      g=group("Surfaces & engraving","Signed offsets in mm. Negative values recess the surface. A physical step replaces a coincident engraving. Unclassified ground stays at zero.");
      fields(g,{engrave:"Site outlines",contours:"DEM contours"});
      for(const [k,title] of Object.entries({road:"Roads",footpath:"Paths",parking:"Car parks",plaza:"Plaza",green:"Green space",beach:"Beach"})){
        field(g,"offset-"+k,title);
        const c=field(g,"trace-"+k,"Trace",null,d=>!d.relief[k]&&d.engrave);
        c.type="checkbox";c.parentElement.className="chk-row";c.parentElement.prepend(c);
      }
      g=group("Water & bank profile","Depths are physical design choices. The shoreline stays mapped. Below-water offsets are illustrative. A clear insert reveals lower steps.");
      const pocket=d=>["insert","recess"].includes(d.treatment);
      field(g,"treatment","Water",{engrave:"Engrave",flush:"Flush",recess:"Recess",insert:"Recess + insert",open:"Open to base"});
      field(g,"depth","Surface drop",null,pocket);
      field(g,"bankPreset","Bank preset",{custom:"Custom",natural:"Natural river",steep:"Steep bank",shallow:"Shallow",canal:"Canal",wall:"Retaining wall",lake:"Lake / pond",coast:"Coast",beach:"Beach"},pocket);
      field(g,"bank","Steps",{none:"Vertical",above:"Above water",below:"Below water",both:"Both"},pocket);
      fields(g,{upper:"Upper steps",upperWidth:"Run per step"},d=>pocket(d)&&["both","above"].includes(d.bank));
      fields(g,{lower:"Lower steps",lowerWidth:"Run per step"},d=>pocket(d)&&["both","below"].includes(d.bank));
      fields(g,{bed:"Extra bed depth",bankLines:"Trace contours"},pocket);
      fields(g,{insertStock:"Insert · 0 = ply",transparent:"Clear insert"},d=>d.treatment==="insert");
      fields(g,{waterLine:"Water outline"},d=>d.treatment!=="flush");
      field(g,"cutBase","Cut base at shoreline",null,d=>d.base>0,true);
      g=group("Buildings & bridges","Bridge designs represent the mapped span. Dry fit supports and trim to bearing height. Block mode schedules full-height blanks.");
      field(g,"buildings","Buildings",{engrave:"Engrave",score:"Score",cut:"Cut sockets",parts:"One ply",blocks:"Block blanks",stacked:"Stacked massing",omit:"Omit"});
      fields(g,{buildingStock:"Building ply"},d=>["stacked","parts"].includes(d.buildings));
      field(g,"buildingGuide","Trace seats",null,d=>["parts","blocks","stacked"].includes(d.buildings));
      field(g,"bridges","Bridge parts");
      const bridge=d=>d.bridges;
      field(g,"bridgeStyle","Detail",{deck:"Flat deck",beam:"Beam",arch:"Arch",truss:"Truss",parapet:"Parapets",piers:"Piers / abutments"},bridge);
      fields(g,{deck:"Deck ply"},bridge);
      field(g,"rail","Side height",null,d=>bridge(d)&&!["deck","piers"].includes(d.bridgeStyle));
      field(g,"pier","Pier stock",null,d=>bridge(d)&&d.bridgeStyle==="piers");
      g=group("Tiles & framing","Seams divide the site at the original scale. Shifts move the grid east and north and can create partial tiles. Auto shift checks buildings and decks on unshifted axes. An external frame adds to the finished size.");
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
      g=group("Stock & nesting","Sheet sizes are per material. Kerf is the measured full cut width. Use zero when your cutter compensates. Plate settings appear after calculation.");
      fields(g,{width:"Sheet width",length:"Sheet length",spacing:"Part spacing",margin:"Edge margin",kerf:"Kerf",tolerance:"Min. detail",toleranceStock:"Ply variation ±"});
      field(g,"rotation","Grain / rotation",{0:"Lock",90:"Quarter turns",180:"Half turns"});
      field(g,"nest","Priority",{waste:"Sheet count",offcut:"Save offcut",travel:"Short travel",assembly:"Assembly order",grid:"Unoptimised"});
      field(g,"reuse","Use cutouts",null,d=>d.nest!=="grid");
      g=group("Registration & pens","Pilots are concealed under the next layer. Registration traces and assembly markers use separate operations.");
      fields(g,{pin:"Pilot Ø · 0 off",pinGap:"Hole clearance",registration:"Placement",annotations:"Layout marks"});
      fabOps.forEach((op,i)=>{
        field(g,"pen"+i,op,{1:"Red",2:"Yellow",3:"Green",4:"Cyan",5:"Blue",6:"Magenta",7:"Black"});
        field(g,"weight"+i,"Weight · mm",{5:".05",9:".09",13:".13",18:".18",25:".25"});
      });
      field(g,"includeDWG","Add compatible sheet DWGs to ZIP",null,null,true);
      const read=()=>{
        for(const {k,node,check,number} of controls){
          if(k==="span")continue;
          if(k.startsWith("offset-"))draft.relief[k.slice(7)]=+node.value;
          else if(k.startsWith("trace-"))draft.marks[k.slice(6)]=node.checked;
          else if(k.startsWith("pen"))draft.colours[+k.at(-1)]=+node.value;
          else if(k.startsWith("weight"))draft.weights[+k.at(-1)]=+node.value;
          else if(k==="bankPreset")continue;
          else draft[k]=check?node.checked:number?(k==="datum"&&!node.value?null:+node.value):node.value;
        }
      };
      function synchronise(target){
        const o=draft;
        for(const {wrap,show} of controls)wrap.hidden=!!show&&!show(o);
        const span=96000*getMetersPerSlab()/o.scale;
        if(target!==el("span"))el("span").value=Number.isFinite(span)?+span.toFixed(5):"";
        const t=state.terrain,dem=t.heightsM?.length;
        const info=o.mode==="flat"?"Flat ground · relief and water stay independent.":!dem?"Load terrain in Analysis or select Flat.":
          "DEM "+t.minM.toFixed(2)+" to "+t.maxM.toFixed(2)+" m. "+(o.mode==="count"?"About "+((t.maxM-(o.datum??t.minM))/o.count).toFixed(2)+" m per level.":o.mode==="auto"?(o.stock*o.scale/1000/o.vertical).toFixed(3)+" m per default ply.":"Review vertical scale after calculation.");
        el("estimate").textContent=info+(o.mode!=="flat"&&o.treatment==="insert"?" Terrain insert tops sit one insert thickness above the cut floor.":"");
        state.fabrication=structuredClone(o);
      }
      function stop(){
        serial++;if(busy)session.close();busy=false;job=null;
        el("build").textContent="Calculate & check";result.hidden=true;status.textContent="";el("edit-area").hidden=true;
      }
      function set(o,preset="custom"){
        stop();draft=structuredClone({...fabDefaults,...o});
        try{draft.library={...JSON.parse(localStorage.getItem("axo-materials")||"{}"),...draft.library};}catch{}
        for(const {k,node,check} of controls){
          if(k==="span")continue;
          if(k.startsWith("offset-"))node.value=draft.relief[k.slice(7)]||0;
          else if(k.startsWith("trace-"))node.checked=draft.marks[k.slice(6)]!==false;
          else if(k.startsWith("pen"))node.value=draft.colours[+k.at(-1)];
          else if(k.startsWith("weight"))node.value=draft.weights[+k.at(-1)]||draft.weight;
          else if(check)node.checked=draft[k];else node.value=draft[k]??(k==="bankPreset"?"custom":"");
        }
        el("preset").value=preset;
        synchronise();
      }
      container.oninput=e=>{
        stop();el("preset").value="custom";
        if(e.target===el("span"))el("scale").value=96000*getMetersPerSlab()/+el("span").value;
        if(e.target===el("bankPreset")){
          const arr=bankPresets[e.target.value];
          if(arr)["bank","upper","lower","upperWidth","lowerWidth","bed"].forEach((k,i)=>el(k).value=arr[i]);
        }else el("bankPreset").value="custom";
        read();synchronise(e.target);
      };
      el("reset").onclick=()=>set(fabricationPresets.minimal,"minimal");
      el("preset").onchange=e=>{if(e.target.value!=="custom")set(fabricationPresets[e.target.value],e.target.value);};
      el("save").onclick=()=>downloadBlob(JSON.stringify(draft,null,2),sanitizeFilenameBase()+"_Fabrication.json","application/json");
      el("load").onclick=()=>el("file").click();
      function restore(value){
        try{
          if(!value)return set(fabricationPresets.minimal,"minimal");
          const d={...fabDefaults,...value};
          checkFabricationInput(d);
          for(const k of ["marks","materials","overrides","adjust","library","relief"])if(!d[k]||typeof d[k]!=="object")throw Error();
          if(!Array.isArray(d.colours)||!Array.isArray(d.weights))throw Error();
          set(d);
        }catch{set(fabricationPresets.minimal,"minimal");status.textContent="Invalid fabrication settings. Defaults restored.";}
      }
      el("file").onchange=async e=>{
        try{restore(JSON.parse(await e.target.files[0].text()));}catch{status.textContent="Cannot read configuration.";}
        e.target.value="";
      };
      document.addEventListener("site-project-loaded",()=>restore(state.fabrication));
      card.addEventListener("toggle",()=>{if(card.open){if(job&&signature!==key())stop();synchronise();}});
      restore(state.fabrication);
      const selection=()=>job&&[...job.sheets,...job.tiles,...job.layouts].find(s=>s.id===el("select").value);
      const hidden=new Set();
      for(const k of Object.keys(fabMaterials)){
        const label=document.createElement("label"),c=document.createElement("input");
        c.type="checkbox";c.checked=true;label.className="chk-row";label.append(c,k);el("options").append(label);
        c.onchange=()=>{if(c.checked)hidden.delete(k);else hidden.add(k);preview();};
      }
      function gate(){
        const s=selection(),block=job.report.errors.length||job.report.warnings.length&&!el("accept").checked;
        for(const b of card.querySelectorAll("[data-fab]"))b.disabled=b.dataset.fab!=="json"&&(block||(!s&&b.dataset.fab==="svg"));
      }
      function preview(){
        if(!job)return;
        const id=el("select").value,s=selection();
        el("edit-area").hidden=true;
        el("view").innerHTML=fabricationPreview(job,id,hidden,+el("section").value);
        el("edit").disabled=!s;
        el("edit").textContent=s?.items?"Adjust parts":"Plate settings";
        el("caption").textContent=s?(s.name||s.id)+" · "+s.material+" · "+s.thickness+" mm · "+s.width+" × "+s.length+" stock"+(s.items?" · "+(s.area*100/s.width/s.length).toFixed(1)+"% used":" · z "+s.bottom+" mm"+(s.z!=null?" · "+s.z.toFixed(2)+" m DEM":"")):
          (id==="water"?"Detail at a water crossing · move the section under Preview options. ":id==="section"?"Physical depth at true proportions. ":"")+"DXF and DWG contain the complete layout. Choose a numbered item for one drawing.";
        gate();
      }
      el("section").oninput=preview;
      el("accept").onchange=gate;
      el("select").onchange=preview;
      el("large").onclick=()=>{el("dialog").querySelector("div").innerHTML=el("view").innerHTML;el("dialog").showModal();};
      el("edit").onclick=()=>{
        const box=el("edit-area"),s=selection();
        if(!box.hidden){box.hidden=true;return;}
        box.hidden=false;
        const plate=s.tile?job.sheets.find(p=>p.id===s.parent):s;
        editPlate(box,plate.original?job.sheets.find(p=>p.id===plate.original):plate,draft,()=>{synchronise();build(s.id);});
      };
      const build=async(reselect="plan")=>{
        if(busy){stop();status.textContent="Calculation cancelled. Settings kept.";return;}
        stop();const run=serial;
        busy=true;el("build").textContent="Cancel calculation";
        try{
          signature=key();const output=await session.run(draft,signature,t=>status.textContent=t);
          if(run!==serial)return;
          if(key()!==signature)throw Error("Site changed. Recalculate.");
          job=output;
          const r=job.report,p=r.packing;
          const text=[r.modelMm.join(" × ")+" mm site · "+r.terrainLayers+" terrain plies",
            "Overall "+r.framedMm.map(v=>+v.toFixed(2)).join(" × ")+" × "+ +r.assembledHeightMm.toFixed(2)+" mm",
            r.tileCount+" tile profiles · "+p.sheets+" sheets · "+p.utilisation.toFixed(1)+"% used"+(!p.complete?" (partial)":""),
            "Baseline "+p.baseline+" sheets · "+(p.wasteMm2/1e6).toFixed(3)+" m² waste"];
          if(r.verticalFactors.length)text.push("Vertical factor "+r.verticalFactors.slice(0,4).map(v=>+v.toFixed(3)).join(" / ")+(r.verticalFactors.length>4?" …":""));
          for(const d of r.depths)text.push(d.key+" "+d.requested+" → "+d.min+(d.max!==d.min?" to "+d.max:"")+" mm");
          if(draft.avoidSeams&&draft.tile==="grid")text.push("Seam shift E / N "+r.seamShiftMm.map(v=>+v.toFixed(2)).join(" / ")+" mm");
          status.textContent=text.join("\n");
          el("issues").textContent=r.errors.length+" errors · "+r.warnings.length+" warnings";
          el("notes").textContent=[...r.errors,...r.warnings,...r.material.map(m=>m.material+" "+m.thicknessMm+" mm · "+m.sheets+" sheets"),r.paths+" paths checked. Validate material and fit separately."].join("\n");
          el("accept").checked=false;el("review").hidden=!r.warnings.length;
          const select=el("select");select.replaceChildren(new Option("Assembled model","plan"),new Option("Exploded assembly","explode"),new Option("Section · physical depth","section"),new Option("Water section","water"));
          for(const [title,group] of [["Plates & parts",job.sheets],["Tiles",job.tiles],["Cutting sheets",job.layouts]]){
            if(!group.length)continue;
            const opts=document.createElement("optgroup");opts.label=title;
            for(const s of group)opts.append(new Option((s.number?s.number+" · ":"")+(s.tile?s.id:s.name||s.id)+" · "+s.thickness+" mm",s.id));
            select.append(opts);
          }
          select.value=reselect;if(!select.value)select.value="plan";
          preview();result.hidden=false;
        }catch(e){if(run===serial)status.textContent=e.message;}
        finally{if(run===serial){busy=false;el("build").textContent="Calculate & check";}}
      };
      el("build").onclick=()=>build();
      for(const btn of card.querySelectorAll("[data-fab]"))btn.onclick=async()=>{
        try{
          if(!job||key()!==signature){stop();throw Error("Site changed. Recalculate material layers.");}
          const format=btn.dataset.fab,base=sanitizeFilenameBase(),file=base+"_1-"+job.o.scale;
          if(format==="json")return downloadBlob(JSON.stringify(job.report,null,2),file+"_Checks.json","application/json");
          if(job.report.errors.length||job.report.warnings.length&&!el("accept").checked)throw Error("Review the geometry checks first.");
          if(format==="zip"){
            btn.disabled=true;btn.textContent="Preparing package…";
            busy=true;const run=serial,caption=status.textContent;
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
              const bytes=await session.pack(base,extra,t=>status.textContent=t);
              if(run!==serial)return;
              status.textContent=caption+(skipped.length?"\n"+skipped.length+" DWGs omitted. See DWG_Exceptions.txt.":"");
              downloadBlob(bytes,file+"_Fabrication.zip","application/zip");
            }finally{
              btn.textContent="Manufacturing package · ZIP";
              if(run===serial){busy=false;el("build").textContent="Calculate & check";if(job)gate();}
            }
            return;
          }
          const data=selection()||combinedDrawing(job);
          downloadBlob(format==="dwg"?await encodeDWG(data):format==="svg"?profileSVG(data,job.span):planDXF(data),file+"_"+data.id+"."+format);
        }catch(e){status.textContent=e.message;}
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
        const id=control("part","Part",s.items[0].id,Object.fromEntries(s.items.map(p=>[p.id,p.id])));
        const x=control("x","Move east",0),y=control("y","Move north",0);
        id.onchange=()=>{[x.value,y.value]=o.adjust[id.value]||[0,0];};id.onchange();
        button("Apply & check",()=>{o.adjust[id.value]=[+x.value,+y.value];apply();});return;
      }
      control("name","Plate "+s.number,s.split?s.name.replace(/ · 1\/\d+$/,""):s.name);
      const material=control("material","Material",s.material);
      const list=document.getElementById("fab-materials");
      list.replaceChildren(...[...new Set([...Object.values(fabMaterials).map(v=>v[0]),...Object.keys(o.library)])].map(v=>new Option(v,v)));
      material.setAttribute("list",list.id);
      for(const [k,t] of Object.entries({thickness:"Thickness",colour:"Colour",width:"Sheet width",length:"Sheet length",kerf:"Kerf",
        engrave:"Engrave",register:"Register",tiled:"Tile this plate"}))control(k,t,s[k]);
      control("rotation","Rotation",s.rotation,{0:"Locked",90:"Quarter turns",180:"Half turns"});
      if(["Terrain","Foundation"].includes(s.role)){
        control("split","Equal plies",s.split||1);
        entries.thickness.value=s.fullThickness||s.thickness;
      }
      if(s.role==="Terrain"&&o.mode==="custom")entries.thickness.disabled=true;
      material.onchange=()=>{
        const record=Object.hasOwn(o.library,material.value)?o.library[material.value]:null;
        if(record)for(const [key,value] of Object.entries(record))if(entries[key])entries[key].value=value;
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
