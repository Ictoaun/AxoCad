import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {writeFileSync,mkdirSync} from 'node:fs';
import {loadNairn} from './load-nairn.mjs';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
const folder=process.argv[2];
if(folder)mkdirSync(folder,{recursive:true});
try{
 const p=await browser.newPage();
 await p.route(/^https?:/,r=>r.abort());
 await p.goto(pathToFileURL(resolve('dist/AxoCAD.html')).href);
 await loadNairn(p);
 const report=await p.evaluate(async()=>{
   const start=performance.now(),master=masterSite();
   const masterMs=performance.now()-start;
   const options={scale:2500,width:800,length:600,stock:2,base:3,treatment:'insert',buildings:'parts',bridges:true,registration:true,depth:4,annotations:true};
   const fab=fabricate(options,master);
   const plan=cadPlan(false,master);
   const model=cadModel(master);
   Object.assign(window,{fab,plan,model});
   return {masterMs,dwgPlanEntities:dwgProfiles(plan).length,plan:checkCAD(plan),model:checkCAD(model),...fab.report,checks:undefined};
 });
 console.log(JSON.stringify(report));
 if(folder){
   const save=async (filename,f)=>{
     const dl=p.waitForEvent('download',{timeout:120000});
     await p.evaluate(f);
     await (await dl).saveAs(resolve(folder,filename));
   };
   await save('Nairn_Fabrication.zip',()=>downloadBlob(fabPackage(fab,'Nairn'),'Nairn.zip'));
   await save('Nairn_Plan_m.dxf',()=>downloadBlob(planDXF(plan),'plan.dxf'));
   await save('Nairn_Plan_m.dwg',async()=>downloadBlob(await encodeDWG(plan),'plan.dwg'));
   await save('Nairn_Model_m.dxf',()=>downloadBlob(planDXF(model),'model.dxf'));
   await save('Nairn_Site.dae',()=>exportColladaDAE());
   await save('Nairn_Plan_mm.dxf',()=>{document.getElementById('sel-export-scale').value='1:1mm';downloadBlob(planDXF(cadPlan()),'mm.dxf');});
   await save('Nairn_Plan_mm.dwg',async()=>downloadBlob(await encodeDWG(cadPlan()),'plan.dwg'));
   await save('Nairn_Flat_1-2500.dxf',()=>{state.fabrication={scale:2500};downloadBlob(planDXF(cadPlan(true)),'flat.dxf');});
   await p.evaluate(()=>document.getElementById('sel-export-scale').value='1:1m');
   for(const individual of [false,true]){
   await p.evaluate(v=>document.getElementById('obj-individual').checked=v,individual);
   const dest=individual?resolve(folder,'Individual'):folder;
   mkdirSync(dest,{recursive:true});
   const obj=p.waitForEvent('download',{predicate:dl=>dl.suggestedFilename().endsWith('.obj')});
   const mtl=p.waitForEvent('download',{predicate:dl=>dl.suggestedFilename().endsWith('.mtl')});
   await p.evaluate(()=>exportOBJandMTL());
   for(const file of await Promise.all([obj,mtl]))await file.saveAs(resolve(dest,file.suggestedFilename()));
   }
   await p.evaluate(()=>{
     const layer=state.layers.find(l=>l.kind==='building');
     state.siteRadiusM=120;state.dataSources=[];state.terrain.heightsM=null;
     state.layers=[{...layer,visible:true,primitives:[{type:'poly',points:[[0,0],[4,0],[4,8],[0,8]],h:4}]}];
     document.getElementById('sel-export-scale').value='1:1mm';
   });
   await save('Calibration_10x20m_mm.dxf',()=>downloadBlob(planDXF(cadPlan()),'known.dxf'));
   await save('Calibration_10x20m_mm.dwg',async()=>downloadBlob(await encodeDWG(cadPlan()),'known.dwg'));
   writeFileSync(resolve(folder,'Nairn_Checks.json'),JSON.stringify(report,null,2));
 }
}finally{await browser.close();}
