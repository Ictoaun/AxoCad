import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadNairn} from './load-nairn.mjs';
const dir=resolve(process.argv[2]||'test-results/examples');
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try{
 const p=await browser.newPage({viewport:{width:1440,height:1000}});
 await p.route(/^https?:/,r=>r.abort());
 await p.goto(pathToFileURL(resolve('dist/AxoCAD.html')).href);
 p.on('pageerror',console.error);
 const save=async (file,fn)=>{
   const wait=p.waitForEvent('download',{timeout:120000});
   await p.evaluate(fn);await (await wait).saveAs(resolve(dir,file));
 };
 const summaries={};
 for(const name of ['Leicester_Flat','Nairn_Riverfront','Nairn_Tiled']){
   if(name==='Leicester_Flat'){
     await p.evaluate(f=>{
       const parsed=parseOSMElements(f.elements,f.lat,f.lon,120,'square');
       replaceSceneLayers(parsed.layers,'Leicester',{siteRadiusM:120,resetTerrain:true});
       Object.assign(state,{geoLat:f.lat,geoLon:f.lon,dataSources:['osm'],siteClipShape:'square'});
     },JSON.parse(readFileSync('tests/fixtures/leicester.json')));
   }else if(name==='Nairn_Riverfront')await loadNairn(p);
   const report=await p.evaluate(async name=>{
     const base=name==='Leicester_Flat'?{...fabricationPresets.urban,stock:1,base:2,frame:'site',frameStock:1,frameCount:2,width:530,length:370,kerf:.08}:
       name==='Nairn_Tiled'?{mode:'count',count:5,scale:2500,width:400,length:400,base:3,stock:2,tile:'grid',registration:true,
          overrides:{Terrain_01:{material:'Grey card',colour:'#afa99e',thickness:1}},treatment:'recess',depth:4}:
       {...fabricationPresets.river,materials:{Terrain:{material:'Plywood',colour:'#d3bd9c'}},
        overrides:{Terrain_07:{material:'Grey card',colour:'#9da2a0'},Terrain_08:{material:'Mountboard',colour:'#edebdb'}},bridgeStyle:'parapet'};
     state.fabrication=structuredClone({...fabDefaults,...base});
     const w=fabricationSession();
     try{
       const job=await w.run(state.fabrication,name,()=>{});
       Object.assign(window,{sample:job,label:name});
       const {paths,errors,warnings,packing,modelMm,durationMs,framedMm,assembledHeightMm,tileCount,depths,verticalFactors}=job.report;
       return {paths,errors,warnings,packing,modelMm,durationMs,framedMm,assembledHeightMm,tileCount,depths,verticalFactors};
     }finally{w.close();}
   },name);
   console.log(name,JSON.stringify(report));summaries[name]=report;
   if(report.errors.length)continue;
   await save(name+'.zip',()=>downloadBlob(fabPackage(sample,label),label+'.zip'));
   await save(name+'.json',()=>downloadBlob(JSON.stringify(state),'Project.json'));
   if(name==='Nairn_Riverfront'){
     await save('Nairn_v1.5.3.1.dae',()=>exportColladaDAE());
     await save('Nairn_v1.5.3.1.stl',()=>exportBinarySTL());
     await save('Nairn_v1.5.3.1.gltf',()=>exportGLTF());
     for(const id of ['plan','explode','section']){
       await p.evaluate(id=>{
         let preview=document.getElementById('preview-141');
         if(!preview){preview=document.createElement("div");document.body.append(preview);preview.id='preview-141';}
         preview.style='position:fixed;inset:0;z-index:99999;background:#fafaf7;padding:15px';
         preview.innerHTML=fabricationPreview(sample,id,new Set(),0);
         preview.querySelector('svg').style='width:100%;height:100%';
       },id);
       await p.screenshot({path:resolve(dir,id+'.png')});
     }
   }
 }
 writeFileSync(resolve(dir,'results.json'),JSON.stringify(summaries,null,2));
 if(Object.values(summaries).some(r=>r.errors.length))throw Error('Rejected example');
}finally{await browser.close();}
