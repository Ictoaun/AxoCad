    const paperMM={A0:[841,1189],A1:[594,841],A2:[420,594],A3:[297,420],A4:[210,297],A5:[148,210]};
    function sheetSpec(paper,orientation,requested){
      let [mmW,mmH]=paperMM[paper];
      if(orientation==="landscape")[mmW,mmH]=[mmH,mmW];
      const dpi=Math.min(requested,Math.floor(25.4*Math.sqrt(39990000/(mmW*mmH))));
      return {paper,mmW,mmH,dpi,width:Math.round(mmW*dpi/25.4),height:Math.round(mmH*dpi/25.4)};
    }
    function selectedSheet(){
      const read=id=>document.getElementById("sheet-"+id).value;
      return {...sheetSpec(read("size"),read("orientation"),+read("dpi")),layout:read("layout"),format:read("format")};
    }
    function describeSheet(){
      const s=selectedSheet(),limited=s.dpi<+document.getElementById("sheet-dpi").value;
      document.getElementById("sheet-note").textContent=s.mmW+" × "+s.mmH+" mm · "+s.width+" × "+s.height+" px · "+s.dpi+" dpi"+(limited?" (40 MP limit)":"")+(s.format==="pdf"?" · Raster PDF":"");
    }

    // One renderer, independent camera framing. Do not change interactive hit
    // areas or wait for encoding while the sheet camera is active.
    function paintSheet(spec){
      const {width,height,layout}=spec,canvas=document.createElement("canvas");
      canvas.width=width;canvas.height=height;
      const pen=canvas.getContext("2d");
      if(!pen)throw Error("Cannot allocate sheet. Select a lower dpi.");
      const fields=["zoom","panX","panY","pitch","yaw","projection","explosion","calloutSide","showTitleBlock","exportFrame"];
      const saved=Object.fromEntries(fields.map(k=>[k,state[k]]));
      const panel=(x,y,w,h,second=false)=>{
        const dest=w===width&&h===height?canvas:document.createElement("canvas");
        if(dest!==canvas){dest.width=w;dest.height=h;}
        const ctx=dest.getContext("2d");
        if(!ctx)throw Error("Cannot allocate panel");
        const scale=Math.min(w,h)/760;
        fitFrame(w/scale,h/scale);
        renderScene(null,{ctx,width:w/scale,height:h/scale,scale,omitCredits:second});
        if(dest!==canvas){pen.drawImage(dest,x,y);dest.width=dest.height=1;}
      };
      const plan=()=>Object.assign(state,{projection:"iso",yaw:0,pitch:90,explosion:0,calloutSide:"none"});
      const explode=()=>Object.assign(state,{projection:"iso",pitch:35.264,explosion:saved.explosion||32});
      try{
        if(layout==="pair"){
          const wide=width>height,gap=Math.round(Math.min(width,height)*.017);
          const a=Math.floor(((wide?width:height)-gap)/2);
          if(drawingPaper()){pen.fillStyle=drawingPaper();pen.fillRect(0,0,width,height);}
          explode();
          panel(0,0,wide?a:width,wide?height:a);
          plan();state.showTitleBlock=false;
          panel(wide?a+gap:0,wide?0:a+gap,wide?width-a-gap:width,wide?height:height-a-gap,true);
        }else{
          if(layout==="plan")plan();
          if(layout==="exploded")explode();
          panel(0,0,width,height);
        }
        return canvas;
      }finally{Object.assign(state,saved);}
    }

    // Preserve physical sizes when importing the image into a layout program.
    function setRasterDpi(bytes,dpi,jpeg){
      if(jpeg){
        if(String.fromCharCode(...bytes.slice(6,10))==="JFIF"){
          const view=new DataView(bytes.buffer,bytes.byteOffset);
          bytes[13]=1;view.setUint16(14,dpi);view.setUint16(16,dpi);return bytes;
        }
        const jfif=Uint8Array.of(255,224,0,16,74,70,73,70,0,1,1,1,dpi>>8,dpi&255,dpi>>8,dpi&255,0,0);
        return new Blob([bytes.slice(0,2),jfif,bytes.subarray(2)]);
      }
      const part=new Uint8Array(21),v=new DataView(part.buffer),ppm=Math.round(dpi/.0254);
      v.setUint32(0,9);part.set([112,72,89,115],4);v.setUint32(8,ppm);v.setUint32(12,ppm);part[16]=1;
      let crc=-1;
      for(const b of part.subarray(4,17)){
        crc^=b;
        for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      v.setUint32(17,~crc);
      const view=new DataView(bytes.buffer,bytes.byteOffset),chunks=[bytes.subarray(0,8)];
      for(let i=8;i<bytes.length;){
        const end=i+12+view.getUint32(i),name=String.fromCharCode(...bytes.subarray(i+4,i+8));
        if(name!=="pHYs")chunks.push(bytes.subarray(i,end));
        if(name==="IHDR")chunks.push(part);
        i=end;
      }
      return new Blob(chunks);
    }

    function sheetPDF(jpeg,{width,height,mmW,mmH}){
      const W=(mmW*72/25.4).toFixed(5),H=(mmH*72/25.4).toFixed(5);
      const chunks=[],offsets=[],encoder=new TextEncoder();
      let cursor=0;
      const put=value=>{
        const bytes=typeof value==="string"?encoder.encode(value):value;
        chunks.push(bytes);cursor+=bytes.length;
      };
      const obj=(body,stream)=>{
        offsets.push(cursor);put(offsets.length+" 0 obj\n<< "+body);
        if(stream){put(" /Length "+stream.length+" >>\nstream\n");put(stream);put("\nendstream");}
        else put(" >>");
        put("\nendobj\n");
      };
      put("%PDF-1.4\n%âãÏÓ\n");
      obj("/Type /Catalog /Pages 2 0 R");
      obj("/Type /Pages /Kids [3 0 R] /Count 1");
      obj("/Type /Page /Parent 2 0 R /MediaBox [0 0 "+W+" "+H+"] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R");
      obj("/Type /XObject /Subtype /Image /Width "+width+" /Height "+height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",jpeg);
      obj("",encoder.encode("q "+W+" 0 0 "+H+" 0 0 cm /Im0 Do Q"));
      const xref=cursor;put("xref\n0 6\n0000000000 65535 f \n");
      offsets.forEach(n=>put(String(n).padStart(10,"0")+" 00000 n \n"));
      put("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
      return new Blob(chunks,{type:"application/pdf"});
    }
    async function encodeSheet(spec){
      const canvas=paintSheet(spec),png=spec.format==="png",type=png?"image/png":"image/jpeg";
      try{
        // JPEG and the JPEG-backed PDF writer require an opaque matte.
        if(!png && !drawingPaper()){
          const pen=canvas.getContext("2d");pen.globalCompositeOperation="destination-over";
          pen.fillStyle="#fff";pen.fillRect(0,0,canvas.width,canvas.height);
        }
        const image=await new Promise(resolve=>canvas.toBlob(resolve,type,.99));
        if(!image||image.type!==type)throw Error("Encoder unavailable at this size. Reduce dpi.");
        const bytes=new Uint8Array(await image.arrayBuffer());
        if(spec.format==="pdf")return sheetPDF(bytes,spec);
        return new Blob([setRasterDpi(bytes,spec.dpi,!png)],{type});
      }finally{canvas.width=canvas.height=1;}
    }
