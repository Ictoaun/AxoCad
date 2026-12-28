import {railway} from './fixtures/rail.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function workerChecks(page,fixture,stress){
  for(const name of ['leicester','highlands','venice','manhattan','sydney','railway','analytic']){
    const site=name==='railway'?railway():name==='analytic'?fixture:JSON.parse(await readFile(new URL('./fixtures/'+name+'.json',import.meta.url)));
    const equal=await page.evaluate(async f=>{
      const args=[f.elements,f.lat,f.lon,f.radius,'square'];
      const result=await processSiteInWorker(args,new AbortController().signal);
      return JSON.stringify(result)===JSON.stringify(parseOSMElements(...args));
    },site);
    assert.ok(equal,'worker and synchronous geometry differ for '+name);
  }
  const checks=await page.evaluate(async stress=>{
    const args=[stress.elements,0,0,500,'square'];
    const reference=JSON.stringify(parseOSMElements(...args));
    const ctrl=new AbortController();
    const pending=prepareSiteGeometry(args,ctrl.signal);
    ctrl.abort();
    const cancelled=await pending.then(()=>false,e=>e.name==='AbortError');
    const batches=[];
    const result=await prepareSiteGeometry(args,new AbortController().signal,n=>batches.push(n));
    const WorkerConstructor=window.Worker;
    let fallback;
    try{
      window.Worker=class{constructor(){throw Error('Worker blocked');}};
      fallback=await prepareSiteGeometry(args,new AbortController().signal);
    }finally{window.Worker=WorkerConstructor;}
    return {cancelled,streamed:batches.length>1&&batches.every((n,i)=>!i||n>batches[i-1]),
      normal:reference===JSON.stringify(result),fallback:reference===JSON.stringify(fallback)};
  },stress);
  assert.deepEqual(checks,{cancelled:true,streamed:true,normal:true,fallback:true});
}
