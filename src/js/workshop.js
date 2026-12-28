    /*serial-start*/
    // Stacked model serializers. SVG uses the exact stock coordinates with
    // only the SVG Y reversal. No printer or viewport transform is involved.
    const plotColours=["#222","#ff0000","#ffff00","#00a000","#00c5d4","#0000ff","#ff00ff","#16191b"];
    const plotPath=p=>"M"+p.points.map(([x,y])=>x+","+(-y)).join("L")+(p.closed?"Z":"");
    function profileSVG(s,span){
      const groups=s.layers.map(([layer,c,w])=>{
        const lines=s.paths.filter(p=>p.layer===layer).map(plotPath).join("");
        return lines?'<g id="'+layer+'" stroke="'+plotColours[c]+'" stroke-width="'+w/100+'"><path d="'+lines+'"/></g>':"";
      });
      const [a,b,c,d]=drawingBounds(s).flatMap(q=>q.slice(0,2));
      const w=Math.max(span,2*Math.abs(a),2*Math.abs(c)),h=Math.max(span,2*Math.abs(b),2*Math.abs(d));
      const [x,y,width,height]=s.view||[-w/2,-h/2,w,h];
      return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'mm" height="'+height+'mm" viewBox="'+[x,y,width,height].join(" ")+'" fill="none"><title>'+escapeXml(s.id)+'</title><desc>'+escapeXml(s.credits.join(" | "))+'</desc><g transform="translate(0,'+(s.view?height:0)+')">'+groups.join("")+'</g></svg>';
    }

    function combinedDrawing(job){
      const {sheets,o}=job,span=Math.max(job.span,...job.report.framedMm,...sheets.map(s=>Math.max(...drawingBounds(s).flat().map(Math.abs))*2));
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
      const {sheets,report:r,o}=job,span=Math.max(job.span,...r.framedMm);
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
      line(40,691,10,(o.mode==="flat"?"Flat site, designed relief":"Datum "+r.datumM.toFixed(3)+" m   /   "+o.mode+" contours")+"    /    "+(o.base?o.baseCount:0)+" foundation plates    /    Overall "+r.framedMm.join(" x ")+" mm");
      line(40,673,10,"Water   "+o.treatment+"    /    "+(r.recessPlies?"Requested drop "+o.depth+" mm, extra bed "+o.bed+" mm":"No design depth")+"    /    Overall height "+r.assembledHeightMm+" mm");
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
        "Check Placement.csv for sheet rotation. Check stock tolerance, margin and kerf before cutting."]);
      section("02    Build from the bottom up",[
        "Keep the cut profiles, including islands. Match loose parts to the diagrams on the following pages.",
        "Use Registration as an optional placement trace on the lower ply. Disable Assembly for production.",
        "Engrave or score before cutting. Cut internal openings before the outer perimeter.",
        "Dry-fit the base and numbered levels. Fit water pieces at their listed levels. Check building seats.",
        "Dimensions include the foundation and terrain. Building pieces are separate."]);
      if(r.depths.length)section("03    Requested and achieved offsets",r.depths.map(d=>d.key+"    "+d.requested+" mm requested    /    "+d.min+" to "+d.max+" mm achievable on this stack"));
      section("04    Review before fabrication",r.warnings.length?r.warnings:["Inspect the design and make a test fit."]);
      end();
      start("Material and alignment");
      y=708;
      section("Stock by material",[
        "Use one set only. Stock packing uses nominal outlines with margins. Check all loose pieces.",
        ...r.material.map(m=>m.material+" "+m.thicknessMm+" mm  ("+m.width+" x "+m.length+")    /    "+m.blanks+" profile blanks    /    "+(m.sheets?m.sheets+" sheets":"frame exceeds stock"))]);
      section("Location and vertical reference",[
        "Site centre   "+r.reference.latitude+", "+r.reference.longitude+"    /    Local X east, Y north",
        "Elevation range "+r.rangeM.map(v=>v.toFixed(3)).join(" to ")+" m    /    Grid spacing "+r.gridSpacingM.toFixed(2)+" m",
        "A grid sample may cover several buildings. Check narrow riverbanks and seats independently."]);
      section("File key",[
        "DXF and SVG contain the same profiles. Placement.csv lists centres for the optional stock layouts.",
        "Registration traces show the next level on its support. Surface and alignment files repeat",
        "operations from the individual drawings. Do not run these twice.",
        "Numbers in Materials.csv match the profile diagrams. Stock layouts may be rotated."]);
      if(job.bridges.length)section("Bridge assembly",["Locate each numbered deck on the plan. Attach L and R to the corresponding long edges. Verify span and trim pier stock to the bearing heights. Refer to Bridges.csv for axes."]);
      section("Sources",r.credits);end();
      for(let i=0;i<sheets.length;i+=6){
        start("Profiles   /   "+(i+1)+" to "+Math.min(i+6,sheets.length));
        line(40,721,10,"Read left to right. Shading shows material to keep. Views fitted individually. See Materials.csv for locations.");
        sheets.slice(i,i+6).forEach((s,j)=>{
          const x=40+j%2*265,y=679-Math.floor(j/2)*211;
          line(x,y,11,(i+j+1)+"    "+s.id.replaceAll("_"," ").slice(0,30),true);
          line(x,y-16,9,(s.material+" "+s.thickness+" mm    /    bottom "+s.bottom+" mm"+(s.z==null?"":"    /    "+s.z.toFixed(2)+" m")).slice(0,51));
          body+="q .3 w .25 .38 .37 RG "+(s.id.startsWith("Water")?".60 .80 .87":".72 .81 .76")+" rg\n";
          const [a,b,c,d]=stockBounds(s.nominal),zoom=144/Math.max(c-a,d-b);
          const xy=([u,v])=>(x+116+zoom*(u-(a+c)/2)).toFixed(3)+" "+(y-105+zoom*(v-(b+d)/2)).toFixed(3);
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

    function fabPackage(job,name,extra={}){
      if(job.report.errors.length)throw Error("Resolve errors before generating files.");
      const files={...extra},put=(file,s)=>{files[file]=AxoZip.strToU8(s);};
      const csv=rows=>rows.map(r=>r.map(v=>{
        let t=String(v??"");if(typeof v==="string"&&/^[=+@\-\t]/.test(t))t="'"+t;
        return '"'+t.replaceAll('"','""')+'"';
      }).join(",")).join("\r\n")+"\r\n";
      for(const s of job.sheets){
        const base=name+"_"+s.id;
        put("DXF/"+base+".dxf",planDXF(s));put("SVG/"+base+".svg",profileSVG(s,job.span));
        for(const [label,ops] of [["Surface",["Engrave","Score"]],["Alignment",["Registration"]]]){
          const paths=s.paths.filter(p=>ops.includes(p.layer));
          if(paths.length)put("Reference/"+base+"_"+label+".dxf",planDXF({...s,paths}));
        }
      }
      for(const tile of job.tiles){
        put("Tiles/"+tile.id+".dxf",planDXF(tile));
        put("Tiles/"+tile.id+".svg",profileSVG(tile,job.span));
      }
      const stock=[];
      for(const s of job.layouts){
        put("Layouts/"+s.id+".dxf",planDXF(s));put("Layouts/"+s.id+".svg",profileSVG(s,job.span));
        for(const item of s.items)stock.push([s.id,s.material,s.thickness,s.width,s.length,item.id,...item.centreMm,item.angle,item.colour]);
      }
      put("Layouts/Placement.csv",csv([["sheet","material","stock_mm","width","length","profile","centre_x_mm","centre_y_mm","rotation_ccw","colour"],...stock]));
      put("Layouts/Utilisation.csv",csv([["sheet","material","stock_mm2","used_mm2","waste_mm2","largest_edge","strip_mm2"],...job.layouts.map(s=>[s.id,s.material,s.width*s.length,s.area,s.width*s.length-s.area,s.offcut.side,s.offcut.area])]));
      put(name+"_All.dxf",planDXF(combinedDrawing(job)));
      put(name+"_Assembly_Guide.pdf",guidePDF(job,name));
      put("Validation.json",JSON.stringify(job.report,null,2));
      put("Fabrication.json",JSON.stringify(job.o,null,2));
      put("Materials.csv",csv([["order","profile","name","role","material","stock_mm","bottom_mm","threshold_m","components","area_mm2","kerf_mm",...fabOps.map(k=>k+"_mm")],
        ...job.sheets.map(s=>[s.number,s.id,s.name,s.role,s.material,s.thickness,s.bottom,s.z,s.shape.length,fabArea(s.nominal),s.kerf,
          ...fabOps.map(k=>s.paths.filter(p=>p.layer===k).reduce((a,p)=>a+pathMM(p),0))])]));
      if(job.schedule.length)put("Buildings.csv",csv([["id","first_x_mm","first_y_mm","height_m","basis","plies","seat_range_mm","bottom_mm","assembled_mm"],...job.schedule]));
      if(job.bridges.length)put("Bridges.csv",csv([["id","x0_mm","y0_mm","x1_mm","y1_mm","span_mm","mean_width_mm","low_mm","high_mm","preset"],...job.bridges]));
      for(const id of ["plan","explode","section","water"])put("Reference/"+id+".svg",fabricationPreview(job,id));
      put("Readme.txt",["AxoCad v__AXO_VERSION__ | Use one output set. Operation references repeat existing marks.",
        "DXF and SVG are alternatives. Cut at 100% in mm. North is up except on packed stock.",
        "All.dxf is an overview of the unsplit plates. Tile files retain the common site origin.",
        "Review Validation.json before use. Check Placement.csv and material assignments.",
        "Kerf values are full widths. Do not compensate twice. Test material fit independently.",
        "Loose bridge side profiles are local elevation drawings. Seat them using Bridges.csv.",
        ...job.report.credits].join("\r\n"));
      return AxoZip.zipSync(files,{level:5});
    }

    function fabricationPreview(job,id,hidden=new Set(),section=0){
      const {sheets,tiles,layouts,span,report:r}=job;
      const single=[...sheets,...tiles,...layouts].find(s=>s.id===id);
      const explode=id==="explode",cut=id==="section"||id==="water";
      const size=Math.max(...r.framedMm,span),gap=explode?size*.105:0;
      const divided=new Set(tiles.map(t=>t.parent));
      const rows=single?[single]:[...sheets.filter(s=>!divided.has(s.id)),...tiles].filter(s=>!s.local&&!hidden.has(s.role)).sort((a,b)=>a.bottom-b.bottom);
      const baseLevel=s=>s.role==="Insert"?s.bottom+.00001:s.bottom;
      const body=[];
      const line=(p,close=true)=>"M"+p.map(q=>q.map(k=>+k.toFixed(4)).join(",")).join("L")+(close?"Z":"");
      const colour=s=>/^#[a-f0-9]{6}$/i.test(s.colour)?s.colour:"#d9d3c6";
      const style=s=>' fill="'+colour(s)+'" fill-rule="evenodd" stroke="#344344"'+(s.role==="Insert"&&job.o.transparent?' fill-opacity=".42"':"");
      let view,stroke=size/1200;
      if(single){
        const [a,b,c,d]=single.items?[0,0,single.width,single.length]:stockBounds(single.nominal);
        const k=Math.max(c-a,d-b),pad=.04*k;stroke=k/950;
        view=[a-pad,-d-pad,c-a+pad*2,d-b+pad*2];
        if(single.items)body.push('<rect width="'+c+'" height="'+d+'" y="'+(-d)+'" fill="#fff" stroke="#94a3b8"/>');
        for(const piece of single.items||[single]){
          const paths=single.items?single.paths.slice(piece.pathStart,piece.pathEnd):single.paths;
          if(!hidden.has("Cut"))body.push('<path d="'+paths.filter(p=>p.layer==="Cut").map(plotPath).join("")+'"'+style(piece)+'/>' );
        }
        for(const [op,ink] of [["Engrave","#435352"],["Score","#ae6038"],["Registration","#a54487"]])
          body.push('<path fill="none" d="'+single.paths.filter(p=>p.layer===op&&!hidden.has(op)).map(plotPath).join("")+'" stroke="'+ink+'"/>');
      }else if(cut){
        // Intersect every ring at the same model ordinate. Pair crossings by
        // parity so openings, islands and voids remain visible.
        let y=section*span/100;
        if(id==="water"&&job.inserts.length&&section===0){
          const [,lo,,hi]=stockBounds(job.inserts[0].nominal);y=(lo+hi)/2;
        }
        const high=r.assembledHeightMm;
        view=[-size*.53,-high-size*.025,size*1.06,high+size*.05];
        if(id==="water"){
          const target=job.inserts[0]?.nominal||job.shoreline;
          const crosses=[];
          for(const ring of fabRings(target||[]))ring.forEach(([x,v],i)=>{
            const [u,w]=ring[(i+1)%ring.length];if((v>y)!==(w>y))crosses.push(x+(u-x)*(y-v)/(w-v));
          });
          if(crosses.length){
            const x=crosses.sort((a,b)=>Math.abs(a)-Math.abs(b))[0],w=Math.min(size,Math.max(35,high*5));
            view=[x-w/2,-high-w*.05,w,high+w*.10];
          }
        }
        stroke=Math.min(.05,job.o.stock*.08);
        for(const s of rows)for(const poly of s.nominal){
          const xs=[];
          for(const ring of poly)ring.forEach(([x,v],i)=>{
            const [u,w]=ring[(i+1)%ring.length];
            if((v>y)!==(w>y))xs.push(x+(u-x)*(y-v)/(w-v));
          });
          xs.sort((a,b)=>a-b);
          for(let i=1;i<xs.length;i+=2)body.push('<rect x="'+xs[i-1]+'" width="'+(xs[i]-xs[i-1])+'" y="'+(-s.bottom-s.thickness)+'" height="'+s.thickness+'"'+style(s)+'/>' );
        }
      }else{
        const zLevels=[...new Set(rows.map(baseLevel).sort((a,b)=>a-b))],rise=r.assembledHeightMm+gap*Math.max(0,zLevels.length-1);
        const zScale=Math.sqrt(.75);
        view=[-size*.75,-size*.41-rise*zScale,size*1.5,size*.82+rise*zScale];
        for(const s of rows){
          const z=s.bottom+gap*zLevels.indexOf(baseLevel(s)),top=z+s.thickness;
          const project=([x,y],h)=>[(x+y)*Math.SQRT1_2,(x-y)*Math.SQRT1_2*.5-h*zScale];
          const sides=[],caps=[];
          for(const poly of s.nominal)for(const ring of poly){
            caps.push(line(ring.map(q=>project(q,top))));
            const orientation=Math.sign(signedPolyArea(ring))*(ring===poly[0]?1:-1);
            ring.forEach((a,i)=>{
              const b=ring[(i+1)%ring.length];
              if(orientation*(b[0]+b[1]-a[0]-a[1])<=0)return;
              sides.push(line([project(a,z),project(b,z),project(b,top),project(a,top)]));
            });
          }
          body.push('<path d="'+sides.join("")+'" fill="'+colour(s)+'" stroke="#526261" stroke-width="'+stroke*.36+'"/><path d="'+caps.join("")+'"'+style(s)+'/>' );
          const marks=s.paths.filter(p=>!hidden.has(p.layer)&&["Registration","Score","Engrave"].includes(p.layer)).map(p=>line(p.points.map(q=>project(q,top)),false));
          if(marks.length)body.push('<path d="'+marks.join("")+'" fill="none" stroke="#596865" stroke-width="'+stroke*.65+'"/>');
        }
      }
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view.join(" ")+'" role="img" aria-label="Fabrication preview" stroke-linejoin="round" stroke-width="'+stroke+'"><desc>'+escapeXml(r.credits.join(" | "))+'</desc>'+body.join("")+'</svg>';
    }
    /*serial-end*/
