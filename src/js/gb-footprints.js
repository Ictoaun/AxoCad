    // Great Britain only. Approximate WGS84 -> OSGB36 Helmert transformation and
    // British National Grid transverse Mercator. Never use this as a survey fit.
    function britishGrid(lat,lon){
      const d=Math.PI/180,s=Math.sin,c=Math.cos,phi=lat*d,lam=lon*d;
      const N=6378137/Math.sqrt(1-.00669437999014*s(phi)**2);
      const x=N*c(phi)*c(lam),y=N*c(phi)*s(lam),z=N*(1-.00669437999014)*s(phi);
      const k=1.0000204894,r=d/3600;
      const X=-446.448+k*x+r*(.8421*y-.247*z),Y=125.157+k*y+r*(-.8421*x+.1502*z),Z=-542.06+k*z+r*(.247*x-.1502*y);
      const a=6377563.396,b=6356256.909,e=1-(b/a)**2,h=Math.hypot(X,Y);
      let p=Math.atan2(Z,h*(1-e));
      for(let i=0;i<5;i++)p=Math.atan2(Z+e*a*s(p)/Math.sqrt(1-e*s(p)**2),h);
      const l=Math.atan2(Y,X)+2*d,t=Math.tan(p),F=.9996012717,n=(a-b)/(a+b);
      const v=a*F/Math.sqrt(1-e*s(p)**2),rho=v*(1-e)/(1-e*s(p)**2),u=v/rho-1;
      const A=p-49*d,B=p+49*d;
      const m=b*F*((1+n+1.25*n*n+1.25*n**3)*A-(3*n+3*n*n+21*n**3/8)*s(A)*c(B)
        +15/8*(n*n+n**3)*s(2*A)*c(2*B)-35/24*n**3*s(3*A)*c(3*B));
      const q=l*c(p);
      return [400000+v*(q+q**3/6*(1-t*t+u)+q**5/120*(5-18*t*t+t**4+14*u-58*t*t*u)),
        m-100000+v*t*(q*q/2+q**4/24*(5-t*t+9*u)+q**6/720*(61-58*t*t+t**4))];
    }
    function gbFrame(lat,lon,radius){
      if(!(lat>=49.8&&lat<61&&lon>=-8.7&&lon<2))return null;
      const [x,y]=britishGrid(lat,lon),cos=Math.cos(lat*Math.PI/180);
      const a=britishGrid(lat,lon+1/(111320*cos)),b=britishGrid(lat+1/111320,lon);
      const ax=a[0]-x,ay=a[1]-y,bx=b[0]-x,by=b[1]-y,det=ax*by-ay*bx;
      const half=radius*Math.max(Math.abs(ax)+Math.abs(bx),Math.abs(ay)+Math.abs(by))+10;
      const areas=[],letters="ABCDEFGHJKLMNOPQRSTUVWXYZ";
      for(let i=Math.floor((x-half)/1e5);i<=(x+half)/1e5;i++)for(let j=Math.floor((y-half)/1e5);j<=(y+half)/1e5;j++){
        if(i>=0&&i<7&&j>=0&&j<13)areas.push(letters[17-Math.floor(j/5)*5+Math.floor(i/5)]+letters[20+i%5-j%5*5]);
      }
      return areas.length?{x,y,ax,ay,bx,by,det,half,areas}:null;
    }

    // In a disposable worker, stream selected polygon members serially. Discard records
    // outside the site before decoding any points. Verify the entire member.
    async function readBritishBuildings({frame,area,buildings=true,woodland=false}){
      const api="https://api.os.uk/downloads/v1/products/OpenMapLocal/downloads?area="+area;
      const load=async(url,start,end)=>{
        const range=start!==undefined;
        const res=await fetch(url,{headers:range?{Range:"bytes="+start+"-"+end}:{},credentials:"omit",referrerPolicy:"no-referrer"});
        if(res.status!==(range?206:200))throw Error(range?"Byte ranges unavailable ("+res.status+")":"OS catalogue HTTP "+res.status);
        const max=range?end-start+1:2e6;
        if(+res.headers.get("content-length")>max)throw Error("Oversized OS response");
        const data=new Uint8Array(await res.arrayBuffer());
        if(data.length>max||range&&data.length!==max)throw Error("Incomplete OS response");
        return data;
      };
      const dec=new TextDecoder(),catalogue=JSON.parse(dec.decode(await load(api)));
      const rec=catalogue.find(e=>e.area===area&&e.fileName?.toLowerCase()==="opmplc_essh_"+area.toLowerCase()+".zip");
      if(!rec||!rec.url.startsWith(api+"&")||!Number.isSafeInteger(rec.size))throw Error("No OS OpenMap Local archive for "+area);
      const tail=await load(rec.url,Math.max(0,rec.size-65536),rec.size-1);
      const dir=new DataView(tail.buffer);
      let p=tail.length-22;
      while(p>=0&&dir.getUint32(p,true)!==0x06054b50)p--;
      if(p<0)throw Error("OS ZIP directory unavailable");
      p=dir.getUint32(p+16,true)-rec.size+tail.length;
      const members=new Map();
      while(p>=0&&p+46<=tail.length&&dir.getUint32(p,true)===0x02014b50){
        const n=dir.getUint16(p+28,true),path=dec.decode(tail.subarray(p+46,p+46+n));
        const name=path.split("/").at(-1);
        if(dir.getUint16(p+10,true)===8){
          members.set(name,{off:dir.getUint32(p+42,true),crc:dir.getUint32(p+16,true),size:dir.getUint32(p+20,true),raw:dir.getUint32(p+24,true)});
        }
        p+=46+n+dir.getUint16(p+30,true)+dir.getUint16(p+32,true);
      }
      const output={records:[],size:0,area,extra:[],skipped:[]};
      const names=[...(buildings?["Building","ImportantBuilding"]:[]),...(woodland?["Woodland"]:[])];
      for(const name of names){
        const member=members.get(area+"_"+name+".shp");
        if(!member||output.size+member.size>96e6||member.raw>400e6){output.skipped.push(name+" missing or above budget");continue;}
        output.size+=member.size;
        try{
          const result=await decode(member);
          if(name==="Building")Object.assign(output,{edition:result.edition,records:result.records});
          else output.extra.push({name,...result});
          // Return verified work even if a subsequent member times out.
          if(typeof WorkerGlobalScope!=="undefined"&&self instanceof WorkerGlobalScope&&name!==names.at(-1))
            self.postMessage({partial:output});
        }catch(e){output.skipped.push(name+" · "+e.message);}
      }
      if(!output.edition&&!output.extra.length)throw Error(output.skipped.join(", "));
      return output;
      async function decode(member){
        const {off,size,raw}=member,bytes=await load(rec.url,off,Math.min(rec.size-1,off+size+1023));
        const head=new DataView(bytes.buffer),i=30+head.getUint16(26,true)+head.getUint16(28,true);
        if(head.getUint32(0,true)!==0x04034b50||i+size>bytes.length)throw Error("OS archive changed during load");
        const stream=new Blob([bytes.subarray(i,i+size)]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        let rest=new Uint8Array(),total=0,crc=-1,first=true;
        const table=new Uint32Array(256);
        for(let j=0;j<256;j++){let v=j;for(let k=0;k<8;k++)v=(v>>>1)^((v&1)?0xedb88320:0);table[j]=v;}
        const records=[],{x,y,half}=frame;
        for(;;){
          const {value,done}=await stream.read();if(done)break;
          total+=value.length;if(total>raw)throw Error("OS member exceeds declared length");
          for(let j=0;j<value.length;j++)crc=table[(crc^value[j])&255]^(crc>>>8);
          const a=new Uint8Array(rest.length+value.length);a.set(rest);a.set(value,rest.length);
          const view=new DataView(a.buffer),u=k=>view.getUint32(k,true),f=k=>view.getFloat64(k,true);
          let j=0;
          if(first){
            if(a.length<100){rest=a;continue;}
            if(view.getUint32(0)!==9994||u(32)!==5)throw Error("Expected OS polygon shapefile");
            first=false;j=100;
          }
          while(j+8<=a.length){
            const end=j+8+2*view.getUint32(j+4);
            if(end-j>4e6||end-j<12)throw Error("Invalid OS record");
            if(end>a.length)break;
            const q=j+8;
            if(u(q)===5&&f(q+4)<=x+half&&f(q+12)<=y+half&&f(q+20)>=x-half&&f(q+28)>=y-half){
              const m=u(q+36),n=u(q+40),start=q+44+4*m;
              if(!m||m>n||n>80000||start+16*n>end||records.length>=40000)throw Error("OS region too complex. Reduce radius.");
              const rings=[];
              for(let k=0;k<m;k++){
                const ring=[],stop=k+1===m?n:u(q+48+4*k),begin=u(q+44+4*k);
                if(stop>n||begin>=stop)throw Error("Invalid OS ring");
                for(let z=begin;z<stop;z++)ring.push([f(start+z*16),f(start+z*16+8)]);
                rings.push(ring);
              }
              records.push([view.getUint32(j),rings]);
            }
            j=end;
          }
          rest=a.slice(j);
        }
        if(first||rest.length||total!==raw||(~crc>>>0)!==member.crc)throw Error("OS archive verification failed");
        return {records,size,area,edition:member.crc.toString(16)};
      }
    }
    // Keep only verified local records for exact repeated requests. Never
    // cache an archive, a failed response or an aborted scene.
    const osLocalCache=new Map();
    function loadBritishArea(frame,area,signal,buildings=true,woodland=false){
      const key=[buildings,woodland,area,frame.x,frame.y,frame.half].join("/");
      const cached=osLocalCache.get(key);
      if(!signal.aborted&&cached&&Date.now()-cached.time<300000)return Promise.resolve({...cached.data,cached:true});
      return new Promise((resolve,reject)=>{
        signal.throwIfAborted();
        const js='('+readBritishBuildings.toString()+')('+JSON.stringify({frame,area,buildings,woodland})+').then(data=>postMessage({data})).catch(e=>postMessage({error:e.message}))';
        const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
        let worker,partial;
        try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
        const abort=()=>finish("OS request cancelled"),timer=setTimeout(()=>partial?finish(null,{...partial,skipped:[...partial.skipped,"Additional members timed out"]}):finish("OS download timed out"),45000);
        function finish(error,data){
          clearTimeout(timer);worker.terminate();signal.removeEventListener('abort',abort);
          if(error||signal.aborted){reject(Error(error||"OS request cancelled"));return;}
          if(!data.skipped.length&&data.records.length+data.extra.reduce((s,v)=>s+v.records.length,0)<5000){
            if(osLocalCache.size>=4)osLocalCache.delete(osLocalCache.keys().next().value);
            osLocalCache.set(key,{time:Date.now(),data});
          }
          resolve(data);
        }
        signal.addEventListener("abort",abort,{once:true});
        worker.onerror=e=>finish(e.message||"OS worker unavailable");
        worker.onmessage=({data})=>{if(data.partial)partial=data.partial;else finish(data.error,data.data);};
      });
    }
    function britishCandidates(frame,records,area,edition,radius,shape,kind="building"){
      const {x,y,ax,ay,bx,by,det}=frame,scale=48/radius;
      const local=([e,n])=>[((e-x)*by-(n-y)*bx)*scale/det,((e-x)*ay-(n-y)*ax)*scale/det];
      const plate=buildClipPolygon(48,shape),primitives=[];
      let rejected=0;
      for(const [id,raw] of records){
        const rings=raw.map(r=>repairSiteRing(r.map(local)));
        if(!rings.every(isSimpleRing)){rejected++;continue;}
        // SHP shells are clockwise. The site's south-positive y axis flips winding.
        const outers=rings.filter(r=>signedPolyArea(r)>0),holes=rings.filter(r=>signedPolyArea(r)<0);
        if(!outers.length){rejected++;continue;}
        for(const outer of outers){
          const cuts=holes.filter(h=>pointInPoly(...h[0],outer));
          for(const face of clipFaces(outer,cuts,plate)){
            primitives.push({...face,type:"poly",closed:true,...(kind==="green"?{surfaceType:"woodland",fill:"#89a780"}:{h:8*scale,hPreScaled:true,estimatedHeight:true,heightBasis:"typology"}),
              source:"OS OpenMap Local",sourceIds:["osgb"],sourceRef:"OpenMapLocal/"+area+"/"+edition+"/"+id,generalized:true});
          }
        }
      }
      return {layers:[{kind,primitives}],rejected};
    }
