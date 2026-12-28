import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {synthetic} from './fixtures/synthetic.mjs';
export async function qualityChecks(p,out){
 const checks=await p.evaluate(async f=>{
   const args=[f.elements,f.lat,f.lon,f.radius,'square'];
   const original=parseOSMElements(...args);
   replaceSceneLayers(original.layers,'Regression',{siteRadiusM:120,resetTerrain:true,siteEvidence:{satellite:{conflict:12}},dataSources:['osm']});
   const grid=Array.from({length:25},(_,i)=>i);grid[6]=NaN;
   finalizeTerrainGrid(grid,5,'Ramp','custom');
   const a=geographicalReport();parseAnyJSON(JSON.stringify(state));const b=geographicalReport();
   return {same:JSON.stringify(a)===JSON.stringify(b),node:state.terrain.heightsM[6],step:b.terrain.nodeSpacingM,
     conflicts:b.acquisition?.satellite.conflict,nodes:b.terrain.interpolatedNodes,master:masterSite().sourceCounts};
 },synthetic());
 assert.equal(checks.node,6);assert.equal(checks.nodes,1);assert.equal(checks.step,62.5);
 assert.equal(checks.conflicts,12);assert.ok(checks.same);assert.equal(checks.master.interpolatedTerrainNodes,1);
 const wait=p.waitForEvent('download');await p.evaluate(()=>document.querySelector('#geo-check').click());
 const saved=await wait;await saved.saveAs(resolve(out,'quality.json'));
 const report=JSON.parse(await readFile(await saved.path()));
 assert.equal(report.categories.length,9);assert.equal(report.accuracyM,null);
 for(const row of report.categories)assert.equal(row.total,row.mapped+row.estimated+row.conflicting+row.unknown);
 return checks;
}
