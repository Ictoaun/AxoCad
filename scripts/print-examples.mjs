// Frozen fixtures only. No external map service or online compiler is used.
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {loadNairn} from './load-nairn.mjs';
import {synthetic} from '../tests/fixtures/synthetic.mjs';

const dir=resolve(process.argv[2]||'test-results/print');
mkdirSync(dir,{recursive:true});
const b=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try{
 const p=await b.newPage();await p.route(/^https?:/,r=>r.abort());
 p.on('pageerror',console.error);
 await p.goto(pathToFileURL(resolve('dist/AxoCAD.html')).href);
 const all={};
 for(const name of ['Nairn','Keyed_Ramp','Circular_Hills','Hybrid','leicester','venice','manhattan','highlands','sydney']){
   const analytic=['Keyed_Ramp','Circular_Hills','Hybrid'].includes(name);
   if(name==='Nairn')await loadNairn(p);
   else await p.evaluate(({f,analytic,name})=>{
     const circle=name==='Circular_Hills',shape=circle?'circle':'square';
     const site=parseOSMElements(f.elements,f.lat,f.lon,120,shape);
     replaceSceneLayers(site.layers,name,{siteRadiusM:120,geoLat:f.lat,geoLon:f.lon,siteClipShape:shape,dataSources:analytic?[]:['osm'],diagramSub:analytic?'Synthetic geometry':'OSM fixture',resetTerrain:true});
     if(analytic){
       if(circle){
         const n=65;
         finalizeTerrainGrid(Array.from({length:n*n},(_,i)=>25*Math.sin(i%n/n*3)*Math.cos(Math.floor(i/n)/n*3)),n,'Synthetic hills','custom');
       }else finalizeTerrainGrid(Array.from({length:81},(_,i)=>i%9),9,'Analytic ramp','custom');
       state.layers.find(l=>l.kind==='road').primitives.push({type:'polyline',points:[[-5,20],[5,24]],widthM:3,bridge:true});
     }
   },{analytic,name,f:analytic?synthetic():JSON.parse(readFileSync('tests/fixtures/'+name+'.json'))});
   try{
     const report=await p.evaluate(async name=>{
       const w=printSession();window.workerSession=w;
       const cfg=name==='Nairn'?{scale:8000,ground:'dem',bridges:false}:
         name==='Hybrid'?{method:'hybrid',buildings:'separate',bridgeStock:'PETG'}:
         ['Keyed_Ramp','Circular_Hills'].includes(name)?{scale:1000,ground:'dem',rows:2,cols:2,keys:true,water:'insert',bridges:false}:
         {scale:1250,bridges:false,ground:'flat'};
       const laser={...fabDefaults,mode:'flat',scale:1000,treatment:'insert',insertStock:1,stock:1,depth:3,base:2};
       const j=await w.run(cfg,laser);
       return {...j.report,parts:j.parts.length,beds:j.beds.length,triangles:j.parts.reduce((s,p)=>s+p.checks.triangles,0)};
     },name);
     all[name]=report;
     console.log(name,report.parts,report.triangles,report.errors,report.elapsedMs);
     if(!report.errors.length){
       const wait=p.waitForEvent('download',{timeout:90000});
       await p.evaluate(async()=>downloadBlob(await workerSession.file('zip'),'Site.zip'));
       await (await wait).saveAs(resolve(dir,name+'.zip'));
     }
   }catch(e){all[name]={errors:[String(e)]};console.log(name,String(e).slice(0,450));}
   finally{await p.evaluate(()=>window.workerSession?.close());}
 }
 writeFileSync(resolve(dir,'Examples.json'),JSON.stringify(all,null,2));
 if(Object.values(all).some(r=>r.errors.length))process.exitCode=1;
}finally{await b.close()}
