import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
import {synthetic} from './fixtures/synthetic.mjs';
export async function printChecks(p,out){
 const click=s=>p.locator(s).first().click();
 const ready=async()=>{
   await p.waitForFunction(()=>document.getElementById("print-metrics").textContent||document.getElementById("print-status").textContent==="Review print settings");
   assert.ok(await p.innerText("#print-metrics"),await p.innerText("#print-message"));
 };
 await click('#btn-studio');await p.selectOption("#fab-method","print");await ready();
 assert.match(await p.innerText('#print-metrics'),/192 mm/);
 await p.fill('#print-width','100');await ready();
 assert.match(await p.innerText('#print-status'),/^1 error/);
 await click('[data-print-step="3"]');assert.ok(await p.isDisabled('[data-print-format=zip]'));
 await click('[data-print-step="0"]');await p.fill('#print-width','225');
 await p.selectOption('#print-buildings','separate');await ready();
 await click('#print-continue');await p.fill('#print-material','Resin');await click('#print-assign');await p.waitForFunction(()=>!document.getElementById("print-assign").disabled);await ready();
 assert.match(await p.innerText('#print-metrics'),/3 beds/);
 await click('#print-continue');
 await p.locator('#print-studio').screenshot({path:resolve(out,'print-beds.png')});
 await click('#print-continue');
 if(await p.isVisible('#print-accept'))await p.check('#print-accept');
 const wait=p.waitForEvent('download');await click('[data-print-format=zip]');
 const bytes=await readFile(await (await wait).path());
 const zip=unzipSync(bytes),r=JSON.parse(strFromU8(zip['Assembly.json']));
 assert.equal(r.parts[0].material,'Resin');
 assert.equal(r.span,192);
 assert.deepEqual(r.errors,[]);
 assert.equal(r.beds.length,3);
 for(const part of r.parts){
   const stl=zip['Parts/'+part.id+'.stl'];assert.equal(stl.length,84+50*part.checks.triangles);
   assert.equal(part.checks.weldedEdgeErrors,0);assert.equal(part.checks.nonManifold+part.checks.winding+part.checks.open+part.checks.degenerate,0);
 }
 assert.match(strFromU8(unzipSync(zip["Site.3mf"])["3D/3dmodel.model"]),/millimeter/);
 await p.selectOption("#print-method","hybrid");await ready();
 await p.selectOption("#print-method","laser");await p.waitForSelector("#fab-result:not([hidden])");
 await click("#fab-close");
 assert.equal(await p.evaluate(()=>{parseAnyJSON(JSON.stringify(state));return state.printSettings.parts.B0001.material;}),"Resin");
 const results=await p.evaluate(async f=>{
   const {layers}=parseOSMElements(f.elements,f.lat,f.lon,120,"square");
   replaceSceneLayers(layers,"Calibration",{siteRadiusM:120,resetTerrain:true});
   finalizeTerrainGrid(Array.from({length:81},(_,i)=>i%9),9,"Analytic ramp","custom");
   const road=state.layers.find(l=>l.kind==="road").primitives;
   road.push({type:"polyline",points:[[-5,20],[5,24]],widthM:3,bridge:true});
   const w=printSession(),result=[];
   try{
     for(const options of [
        {ground:"dem",rows:2,cols:2,keys:true,water:"insert",bridges:false},
        {ground:"dem",buildings:"separate",water:"off",bridges:true},
        {method:"hybrid",buildings:"separate",bridges:true}
     ]){
       const j=await w.run({...options,scale:1000,width:260,length:260},{...fabDefaults,mode:"flat",scale:1000,treatment:"insert",insertStock:1,stock:1});
       const packed=j.report.errors.length?{}:AxoZip.unzipSync(await w.file("zip"));
       result.push({errors:j.report.errors,laser:!!packed['Laser.zip'],sizes:j.parts.map(p=>[p.id,...p.size]),span:j.report.span});
     }
   }finally{w.close();}
   return result;
 },synthetic());
 assert.ok(results.every(r=>!r.errors.length&&r.span===240),JSON.stringify(results));
 assert.ok(results[0].sizes.filter(p=>p[0].startsWith('Tile')).length===4);
 assert.ok(results[0].sizes.some(p=>p[0].startsWith('Water')));
 assert.ok(results[1].sizes.some(p=>p[0].startsWith('Bridge')));
 assert.deepEqual(results[2].sizes.find(p=>p[0]==='B0001').slice(1),[20,20,12]);
 assert.ok(results[2].laser);
 const circular=await p.evaluate(async f=>{
   const {layers}=parseOSMElements(f.elements,f.lat,f.lon,120,"circle");
   replaceSceneLayers(layers,"Contour edges",{siteRadiusM:120,siteClipShape:"circle",resetTerrain:true});
   const w=printSession(),n=65;
   const options={scale:1000,ground:"dem",rows:2,cols:2,keys:true,water:"insert",bridges:false};
   try{
     finalizeTerrainGrid(Array.from({length:n*n},(_,i)=>25*Math.sin(i%n/n*3)*Math.cos(Math.floor(i/n)/n*3)),n,"Synthetic hills","custom");
     const j=await w.run(options);
     const a=j.parts.filter(p=>p.role==="terrain");
     const bounds=[0,1,2].map(k=>Math.min(...a.map(p=>p.lo[k])));
     let protectedBase=false;
     try{await w.run({...options,depth:3});}catch(e){protectedBase=/solid foundation/.test(e.message);}
     return {errors:j.report.errors,bounds,tiles:a.length,protectedBase,
       inserts:j.parts.filter(p=>p.role==="water").length,invalid:j.parts.some(p=>p.checks.weldedEdgeErrors||p.checks.degenerate)};
   }finally{w.close();}
 },synthetic());
 assert.deepEqual(circular.errors,[]);assert.equal(circular.tiles,4);
 assert.deepEqual(circular.bounds,[-120,-120,0]);
 assert.ok(circular.inserts&&circular.protectedBase&&!circular.invalid);
 return {components:r.parts.length,bytes:bytes.length,results,circular};
}
