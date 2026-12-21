import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {synthetic} from '../tests/fixtures/synthetic.mjs';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try{
 const p=await browser.newPage();
 await p.route(/^https?:/,r=>r.abort());
 for(const file of process.argv.slice(2)){
 await p.goto(pathToFileURL(resolve(file)).href);
 console.log(file,await p.evaluate(async f=>{
  const parsed=parseOSMElements(f.elements,f.lat,f.lon,f.radius,'square');
  replaceSceneLayers(parsed.layers,f.name,{siteRadiusM:f.radius,resetTerrain:true});
  const b=state.layers.find(l=>l.kind==='building').primitives[0];
  b.points=[[0,0],[4,0],[4,8],[0,8]];b.h=4;
  const id=x=>document.getElementById(x),ext=(pts,k)=>Math.max(...pts.map(q=>q[k]))-Math.min(...pts.map(q=>q[k]));
  const plan=cadPlan(),xy=plan.paths.find(v=>v.layer==='Buildings').points;
  const tests=[];
  for(let i=0;i<5;i++){
   const t=performance.now(),out=planDXF(cadPlan());
   tests.push([performance.now()-t,new Blob([out]).size]);
  }
  const dwgT=performance.now(),dwg=await encodeDWG(plan),dwgMs=performance.now()-dwgT;
  const wall=()=>buildUnified3DExportData().groups.find(g=>g.name==='Buildings_Walls').tris.flatMap(t=>t.v);
  state.heightScale=1;const z=ext(wall(),2);state.heightScale=2;state.roadWidthScale=1.6;
  const adjustedZ=ext(wall(),2),adjustedPlan=planDXF(cadPlan());
  finalizeTerrainGrid(Array.from({length:81},(_,i)=>i%9),9,'Ramp','custom');
  Object.assign(state.terrain,{enabled:true,drape:true,reliefScale:3});
  const topo=buildUnified3DExportData().groups.find(g=>g.name==='Topography').tris.flatMap(t=>t.v);
  return {xy:[ext(xy,0),ext(xy,1)],z,adjustedZ,planInvariant:planDXF(plan)===adjustedPlan,hasMM:!!id('sel-export-scale').querySelector('option[value="1:1mm"]'),span:ext(topo,0),rise:ext(topo,2),dxfMedianMs:tests.sort((a,b)=>a[0]-b[0])[2][0],dxfBytes:tests[0][1],dwgMs,dwgBytes:dwg.length};
 },synthetic()));
 }
}finally{await browser.close();}
