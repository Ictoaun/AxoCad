import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function regionalChecks(page){
 const fixture=async name=>JSON.parse(await readFile(new URL('./fixtures/'+name+'.json',import.meta.url)));
 const captured=await page.evaluate(async({access,eye})=>{
  const {lat,lon,radius}=access;
  const backup=britishCandidates(gbFrame(lat,lon,radius),access.records,'SK',access.edition,radius,'square','road');
  const site=parseOSMElements([],lat,lon,radius);
  const fill=()=>supplementMissingTransport(site,backup,radius,{roads:true},true);
  const added=fill(),repeat=fill(),routes=site.layers.find(l=>l.kind==='road').primitives;
  const metres=routes.reduce((n,p)=>n+p.points.slice(1).reduce((s,[x,y],i)=>s+Math.hypot(x-p.points[i][0],y-p.points[i][1]),0)*radius/48,0);
  const detail=await processSiteInWorker([eye.elements,eye.lat,eye.lon,eye.radius,'square'],new AbortController().signal);
  const buildings=detail.layers.find(l=>l.kind==='building').primitives;
  return {added,repeat,metres,source:routes.every(p=>p.estimatedWidth&&p.sourceIds.includes('osgb')),
    parents:detail.counts.nonSolidEnvelopes,parts:buildings.filter(p=>p.structuralParent&&p.buildingPart).length,
    total:buildings.length,largest:Math.max(...routes.flatMap(p=>p.points.flat().map(Math.abs)))};
 },{access:await fixture('local-access'),eye:await fixture('open-structure')});
 assert.equal(captured.added,4);assert.equal(captured.repeat,0);
 assert.equal(captured.source,true);assert.ok(Math.abs(captured.metres-192.09)<.05&&captured.largest===48);
 assert.equal(captured.parents,2);assert.equal(captured.parts,12);assert.equal(captured.total,12);
 return captured;
}
