import {chromium} from 'playwright';import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import {pathToFileURL} from 'node:url';
const b=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true});try{
const p=await b.newPage({viewport:{width:1400,height:1000}});await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(process.argv[2]||process.cwd()+'/dist/AxoCAD.html').href);
const f=JSON.parse(gunzipSync(fs.readFileSync('tests/fixtures/nairn.json.gz')));
console.log(JSON.stringify(await p.evaluate(async f=>{
const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0));
const tiles=f.vector.tiles.map(({z,x,y,base64})=>({z,x,y,layers:readMVT(bytes(base64))}));
const raster=async source=>{const bmp=await createImageBitmap(new Blob([bytes(f.raster[source].base64)],{type:'image/png'}));const c=document.createElement('canvas');c.width=c.height=bmp.width;const pen=c.getContext('2d');pen.drawImage(bmp,0,0);return {size:c.width,source,classes:classifyRaster({size:c.width,pixels:pen.getImageData(0,0,c.width,c.height).data},source==='io'?IO_PALETTE:ESA_PALETTE)}};
const a=await raster('io'),e=await raster('esa'),r=parseOSMElements(f.elements,f.lat,f.lon,f.radius,'square'),v=makeVectorResult(tiles,f.lat,f.lon,f.radius,'square');
const w=o=>o.layers.find(l=>l.kind==='water').primitives;const before=w(r).slice();const mps=f.radius/48;
const measure=ps=>ps.filter(p=>p.type==='poly').map(p=>({kind:p.waterType,area:Math.round(Math.abs(signedPolyArea(p.points))*mps*mps),overlap:Math.round(polygonEngine.intersection([p.points,...(p.holes||[])],before.filter(q=>q.type==='poly').map(q=>[q.points,...(q.holes||[])])).reduce((s,z)=>s+Math.abs(signedPolyArea(z[0]))*mps*mps,0)),bounds:[Math.min(...p.points.map(q=>q[0])),Math.min(...p.points.map(q=>q[1])),Math.max(...p.points.map(q=>q[0])),Math.max(...p.points.map(q=>q[1]))].map(x=>+x.toFixed(2))}));
const source=measure(w(v));fuseVectorSurfaces(r,v,f.radius,'square',ALL_SITE_FILTERS);const vectors=measure(w(r).filter(p=>p.generalized));addEstimatedCover(r,fuseClassifications(a,e),f.radius,'square',ALL_SITE_FILTERS);const satellite=measure(w(r).filter(p=>p.waterType==='satellite-classified water'));
return {direct:measure(before),source,vectors,satellite,size:a.size};
},f),null,2));}finally{await b.close()}
