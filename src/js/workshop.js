    // Stacked model serializers. SVG uses the exact stock coordinates with
    // only the SVG Y reversal. No printer or viewport transform is involved.
    const plotColours=["#222","#ff0000","#ffff00","#00a000","#00c5d4","#0000ff","#ff00ff","#16191b"];
    const plotPath=p=>"M"+p.points.map(([x,y])=>x+","+(-y)).join("L")+(p.closed?"Z":"");
    function profileSVG(s,span){
      const groups=s.layers.map(([layer,c,w])=>{
        const lines=s.paths.filter(p=>p.layer===layer).map(plotPath).join("");
        return lines?'<g id="'+layer+'" stroke="'+plotColours[c]+'" stroke-width="'+w/100+'"><path d="'+lines+'"/></g>':"";
      });
      return '<svg xmlns="http://www.w3.org/2000/svg" width="'+span+'mm" height="'+span+'mm" viewBox="'+[-span/2,-span/2,span,span].join(" ")+'" fill="none"><title>'+s.id+'</title><desc>'+escapeXml(s.credits.join(" | "))+'</desc>'+groups.join("")+'</svg>';
    }

    function stockLayouts(job){
      const {sheets,span,o}=job,layouts=[],step=span+4;
      const cols=Math.max(1,Math.floor((o.width+4)/step)),rows=Math.max(1,Math.floor((o.length+4)/step));
      for(const t of [...new Set(sheets.map(s=>s.thickness))]){
        let page;
        sheets.filter(s=>s.thickness===t).forEach((s,i)=>{
          const k=i%(cols*rows);
          if(!k){page={...s,id:"Stock_"+(layouts.length+1),paths:[],items:[]};layouts.push(page);}
          const dx=span/2+k%cols*step,dy=span/2+Math.floor(k/cols)*step;
          page.items.push({id:s.id,centreMm:[dx,dy]});
          for(const p of s.paths)page.paths.push({...p,points:p.points.map(([x,y])=>[cadRound(x+dx),cadRound(y+dy)])});
        });
      }
      return layouts;
    }

    function combinedDrawing(job){
      const {sheets,span,o}=job;
      const data={...sheets[0],id:"All",paths:[]},gap=Math.max(10,span*.06);
      const cols=Math.ceil(Math.sqrt(sheets.length));
      sheets.forEach((s,i)=>{
        const dx=i%cols*(span+gap),dy=-Math.floor(i/cols)*(span+gap);
        for(const p of s.paths)data.paths.push({...p,points:p.points.map(([x,y])=>[cadRound(x+dx),cadRound(y+dy)])});
        if(o.annotations){
          // North arrow and binary sheet number in the margin, never on a cut.
          const y=dy+span/2+gap*.2,x=dx-span/2,h=gap*.5;
          const mark=points=>data.paths.push({points,layer:"Assembly",closed:false});
          mark([[x,y],[x,y+h],[x-h*.24,y+h*.65],[x,y+h],[x+h*.24,y+h*.65]]);
          for(let k=0;k<8;k++)mark([[x+(k+1)*h,y],[x+(k+1)*h,y+h*((i+1)&(128>>k)?1:.3)]]);
        }
      });
      return data;
    }

    // Small vector PDF writer for dimensioned assembly diagrams. Coordinates
    // are PDF points. Each page uses base-14 fonts and ASCII content.
    function guidePDF(job,name){
      const {sheets,report:r,o,span}=job;
      const pages=[];let body="";
      const ascii=s=>String(s).replaceAll("©","(c)").replaceAll("·","-").replace(/[^ -~]/g," ");
      const line=(x,y,size,s,bold=false)=>{body+="BT /"+(bold?"B":"F")+" "+size+" Tf "+x+" "+y+" Td ("+ascii(s).replace(/[()\\]/g,"\\$&")+") Tj ET\n";};
      const rule=y=>{body+="0.78 0.82 0.81 RG .5 w 40 "+y+" m 555 "+y+" l S\n";};
      const start=title=>{
        body="0.12 0.23 0.24 rg\n";
        line(40,793,10,"AxoCad   /   v__AXO_VERSION__                                         PHYSICAL SITE MODEL     /     1:"+o.scale,true);
        rule(780);line(40,745,21,title.slice(0,42),true);
        rule(50);line(40,33,9,"Assembly reference only    /    Use DXF or SVG in mm at 100%    /    North up");line(530,33,9,String(pages.length+1),true);
      };
      const end=()=>pages.push(body);
      start(name.replaceAll("_"," ")+"   /   Assembly guide");
      line(40,712,12,r.modelMm.map(v=>+v.toFixed(3)).join(" x ")+" mm    /    "+r.terrainLayers+" terrain plies    /    "+o.stock+" mm stock",true);
      line(40,691,10,"Datum "+r.datumM.toFixed(3)+" m    /    Interval "+r.intervalM.toFixed(3)+" m    /    Vertical factor "+o.vertical+"    /    Foundation "+o.base+" mm");
      line(40,673,10,"Water   "+o.treatment+"    /    Requested pocket "+r.recessPlies+" plies, limited locally by the terrain stack.");
      line(40,655,10,"Water recesses are fabrication settings. Riverbed depths are unknown.");
      let y=616;
      const section=(title,rows)=>{
        if(y<115){end();start("Notes and checks");y=704;}
        line(40,y,12,title,true);y-=23;
        for(const row of rows){
          for(const chunk of ascii(row).match(/.{1,91}(?:\s|$)|\S{1,91}/g)||[]){
            if(y<70){end();start("Notes and checks");y=704;}
            line(40,y,10,chunk);y-=16;
          }
        }
        y-=16;
      };
      section("01    Check the drawing",[
        "Confirm mm with a known dimension. Keep the common site centre and north orientation.",
        "Red or other assigned colours are layer identifiers. Check each operation in your software.",
        "Check material, clearance, minimum widths and kerf on a test piece before using stock.",
        "Stock estimates use rectangular frames with 4 mm between frames. Check bed margins."]);
      section("02    Build from the bottom up",[
        "Keep the cut profiles, including islands. Match loose parts to the diagrams on the following pages.",
        "Use Registration as an optional placement trace on the lower ply. Disable Assembly for production.",
        "Engrave or score before cutting. Cut internal openings before the outer perimeter.",
        "Dry-fit the base and numbered levels. Fit water pieces at their listed levels. Check building seats.",
        "Dimensions include the foundation and terrain. Building pieces are separate."]);
      section("03    Review before fabrication",r.warnings.length?r.warnings:["Inspect the design and make a test fit."]);
      end();
      start("Material and alignment");
      y=708;
      section("Stock estimate",[
        "Sheet size "+o.width+" x "+o.length+" mm. Allow additional space for your machine and material.",
        ...r.material.map(m=>m.thicknessMm+" mm stock    /    "+m.blanks+" profile blanks    /    "+(m.sheets?m.sheets+" sheets":"frame exceeds stock"))]);
      section("Location and vertical reference",[
        "Site centre   "+r.reference.latitude+", "+r.reference.longitude+"    /    Local X east, Y north",
        "Elevation range "+r.rangeM.map(v=>v.toFixed(3)).join(" to ")+" m    /    Grid spacing "+r.gridSpacingM.toFixed(2)+" m",
        "A grid sample may cover several buildings. Check narrow riverbanks and seats independently."]);
      section("File key",[
        "DXF and SVG contain the same profiles. Placement.csv lists centres for the optional stock layouts.",
        "Registration traces show the next level on its support. Surface and alignment files repeat",
        "operations from the individual drawings. Do not run these twice.",
        "Numbers in Materials.csv match the profile diagrams. The orientation stays fixed on every sheet."]);
      section("Sources",r.credits);end();
      for(let i=0;i<sheets.length;i+=6){
        start("Profiles   /   "+(i+1)+" to "+Math.min(i+6,sheets.length));
        line(40,721,10,"Read left to right. Shading shows material to keep. White indicates an opening or offcut.");
        sheets.slice(i,i+6).forEach((s,j)=>{
          const x=40+j%2*265,y=679-Math.floor(j/2)*211;
          line(x,y,11,(i+j+1)+"    "+s.id.replaceAll("_"," "),true);
          line(x,y-16,9,s.thickness+" mm    /    "+s.shape.length+(s.shape.length===1?" piece":" pieces")+(s.z==null?"":"    /    "+s.z.toFixed(3)+" m"));
          body+="q .3 w .25 .38 .37 RG "+(s.id.startsWith("Water")?".60 .80 .87":".72 .81 .76")+" rg\n";
          const xy=([a,b])=>(x+116+150*a/span).toFixed(3)+" "+(y-105+150*b/span).toFixed(3);
          body+=".85 .88 .87 RG "+(x+41)+" "+(y-180)+" 150 150 re S .25 .38 .37 RG\n";
          for(const p of s.paths)if(p.layer==="Cut")body+=p.points.map((q,k)=>xy(q)+(k?" l":" m")).join("\n")+" h\n";
          body+="B* Q\n";
        });
        end();
      }
      const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(5+i*2)+" 0 R").join(" ")+"] >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
      pages.forEach((content,i)=>objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R /B 4 0 R >> >> /Contents "+(6+i*2)+" 0 R >>","<< /Length "+content.length+" >>\nstream\n"+content+"endstream"));
      let pdf="%PDF-1.4\n",xref="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n";
      objects.forEach((v,i)=>{xref+=String(pdf.length).padStart(10,"0")+" 00000 n \n";pdf+=(i+1)+" 0 obj\n"+v+"\nendobj\n";});
      return pdf+xref+"trailer\n<< /Size "+(objects.length+1)+" /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF\n";
    }

    function fabPackage(job,name){
      if(job.report.errors.length)throw Error("Resolve errors before generating files.");
      const files={},put=(file,s)=>{files[file]=AxoZip.strToU8(s);};
      const csv=rows=>rows.map(r=>r.join(",")).join("\r\n")+"\r\n";
      for(const s of job.sheets){
        const base=name+"_"+s.id;
        put("DXF/"+base+".dxf",planDXF(s));put("SVG/"+base+".svg",profileSVG(s,job.span));
        for(const [label,ops] of [["Surface",["Engrave","Score"]],["Alignment",["Registration"]]]){
          const paths=s.paths.filter(p=>ops.includes(p.layer));
          if(paths.length)put("Reference/"+base+"_"+label+".dxf",planDXF({...s,paths}));
        }
      }
      const stock=[];
      if(job.report.material.every(m=>m.sheets))for(const s of stockLayouts(job)){
        put("Layouts/"+s.id+".dxf",planDXF(s));
        for(const item of s.items)stock.push([s.id,s.thickness,item.id,...item.centreMm]);
      }
      if(stock.length)put("Layouts/Placement.csv",csv([["sheet","stock_mm","profile","centre_x_mm","centre_y_mm"],...stock]));
      put(name+"_All.dxf",planDXF(combinedDrawing(job)));
      put(name+"_Assembly_Guide.pdf",guidePDF(job,name));
      put("Validation.json",JSON.stringify(job.report,null,2));
      put("Materials.csv",csv([["order","profile","stock_mm","threshold_m","components","area_mm2"],...job.report.checks.map((c,i)=>[i+1,c.id,c.thicknessMm,c.levelM,c.components,c.areaMm2])]));
      if(job.schedule.length)put("Buildings.csv",csv([["id","first_x_mm","first_y_mm","height_m","basis","nominal_plies","seat_range_m"],...job.schedule]));
      put("Readme.txt",["AxoCad v__AXO_VERSION__ | Use one output set only. Reference separates operations already in DXF.",
        "All.dxf = overview, left to right. Layouts = optional stock grids. No kerf or margins applied.",
        "DXF and SVG are at final size in mm. Use the page bounds for SVG alignment. North is up.",
        "Review the guide, validation and material schedule. Digital checks do not establish manufacturability.",
        "Registration traces belong on covered surfaces. Assembly markers are for reference only.",
        ...job.report.credits].join("\r\n"));
      return AxoZip.zipSync(files,{level:5});
    }

    function fabricationPreview(job,id){
      const {span,sheets,stack,inserts,parts}=job;
      const single=sheets.find(s=>s.id===id),explode=id==="explode";
      const order=single?[single]:[...stack,...inserts,...parts];
      const depth=explode?.17*span:0;
      const content=order.map((s,i)=>{
        const fill=s.id.startsWith("Water")?"#89bed6":s.id==="Buildings"?"#fafaf7":s.id==="Base_Plate"?"#c6bda9":"hsl(95 19% "+(69+i*19/order.length)+"%)";
        const d=op=>s.paths.filter(p=>p.layer===op).map(plotPath).join("");
        const transform=explode?"translate(0,"+((order.length-1)/2-i)*depth+") scale(.88 .42) rotate(-35)":"";
        return '<g transform="'+transform+'" stroke-width="'+span/620+'"><path d="'+d("Cut")+'" fill="'+fill+'" fill-rule="evenodd" stroke="#455557"/><path d="'+d("Engrave")+d("Score")+'" fill="none" stroke="#4a615b"/><path d="'+d("Registration")+'" fill="none" stroke="#a34679"/></g>';
      });
      const w=span*(explode?1.34:1.05),h=explode?span*.69+(order.length-1)*depth:w;
      return '<svg viewBox="'+[-w/2,-h/2,w,h].join(" ")+'" role="img" aria-label="Material profiles">'+content.join("")+'</svg>';
    }

    function setupWorkshop(){
      const el=id=>document.getElementById("fab-"+id),card=el("card"),result=el("result"),status=el("status");
      let job=null,signature="";
      const key=()=>JSON.stringify([state.geoLat,state.geoLon,state.siteRadiusM,state.docName,state.siteClipShape,
        state.terrain.heightsM,state.terrain.sourceLabel,state.dataSources,presentationLayers().map(l=>[l.kind,l.visible,l.primitives])]);
      fabOps.forEach((op,i)=>{
        const label=document.createElement("label"),select=document.createElement("select");
        label.className="col";label.textContent=op;select.id="fab-colour"+i;
        ["Red","Yellow","Green","Cyan","Blue","Magenta","Black"].forEach((c,j)=>select.add(new Option(c,j+1)));
        select.value=fabDefaults.colours[i];label.append(select);el("pens").append(label);
      });
      function settings(){
        const o={};
        for(const [name,v] of Object.entries(fabDefaults)){
          const input=el(name);
          if(input)o[name]=typeof v==="boolean"?input.checked:typeof v==="string"?input.value:name==="datum"&&!input.value?null:+input.value;
        }
        o.colours=fabOps.map((_,i)=>+el("colour"+i).value);
        return o;
      }
      const refresh=e=>{
        if(e?.target===el("span")){
          if(+el("span").value>0)el("scale").value=96000*getMetersPerSlab()/+el("span").value;
          else el("scale").value="";
        }
        const o=settings(),mm=96000*getMetersPerSlab()/o.scale;
        if(e?.target!==el("span"))el("span").value=Number.isFinite(mm)?+mm.toFixed(5):"";
        el("depth").disabled=o.treatment==="engrave";
        el("estimate").textContent="Each ply represents "+ +(o.scale*o.stock/1000/o.vertical).toFixed(4)+" m. Recesses round up to whole plies and stop at the base. Depth is a design setting.";
        result.hidden=true;job=null;status.textContent="";
      };
      card.addEventListener("toggle",()=>{if(card.open)refresh();});
      el("settings").addEventListener("input",refresh);
      function preview(){
        const id=el("select").value,s=job.sheets.find(s=>s.id===id);
        el("view").innerHTML=fabricationPreview(job,id);
        el("caption").textContent=s?s.thickness+" mm stock · "+s.shape.length+(s.shape.length===1?" piece":" pieces")+(s.z==null?"":" · "+s.z.toFixed(3)+" m"):
          "Schematic preview · DXF and DWG include all profiles side by side.";
        for(const b of card.querySelectorAll("[data-fab]"))b.disabled=b.dataset.fab!=="json"&&(!!job.report.errors.length||(!s&&b.dataset.fab==="svg"));
      }
      el("select").onchange=preview;
      el("build").onclick=async()=>{
        status.textContent="Sectioning elevation grid…";el("build").disabled=true;result.hidden=true;
        try{
          await new Promise(r=>setTimeout(r,30));
          signature=key();job=fabricate(settings());
          const r=job.report;
          status.textContent=r.modelMm.map(v=>+v.toFixed(2)).join(" × ")+" mm · "+r.terrainLayers+" terrain plies + "+job.inserts.length+" inserts\n"+
            r.material.map(m=>m.blanks+" blanks at "+m.thicknessMm+" mm · "+(m.sheets?m.sheets+" sheets":"check stock")).join("\n");
          el("issues").textContent=r.errors.length+" errors · "+r.warnings.length+" warnings";
          el("notes").textContent=[...r.errors,...r.warnings,r.paths+" paths checked. Review physical tolerances and support."].join("\n");
          const select=el("select");select.replaceChildren(new Option("Assembled plan","plan"),new Option("Exploded profiles","explode"));
          for(const s of job.sheets)select.add(new Option(s.id.replaceAll("_"," "),s.id));
          preview();result.hidden=false;
        }catch(e){status.textContent=e.message;job=null;}finally{el("build").disabled=false;}
      };
      for(const btn of card.querySelectorAll("[data-fab]"))btn.onclick=async()=>{
        try{
          if(!job||key()!==signature){refresh();throw Error("Site changed. Recalculate material layers.");}
          const format=btn.dataset.fab,base=sanitizeFilenameBase(),file=base+"_1-"+job.o.scale;
          const selection=job.sheets.find(s=>s.id===el("select").value);
          if(format==="json")return downloadBlob(JSON.stringify(job.report,null,2),file+"_Checks.json","application/json");
          if(job.report.errors.length)throw Error("Resolve geometry errors first.");
          if(format==="zip")return downloadBlob(fabPackage(job,base),file+"_Fabrication.zip","application/zip");
          const data=selection||combinedDrawing(job);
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
