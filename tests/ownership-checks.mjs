import {synthetic} from './fixtures/synthetic.mjs';
import {writeFile} from 'node:fs/promises';
export async function ownershipChecks(page,out){
  const report=await page.evaluate(f=>{
    const {layers}=parseOSMElements(f.elements,f.lat,f.lon,f.radius,'square');
    replaceSceneLayers(layers,'Ownership',{siteRadiusM:120,siteClipShape:'square',resetTerrain:true});
    const road=state.layers.find(l=>l.kind==="road");
    for(const l of state.layers)l.primitives=[];
    road.primitives=[{type:"line",x1:-35,x2:35,y1:0,y2:0,widthM:10}];
    state.layers.find(l=>l.kind==="green").primitives=[{type:"poly",points:[[-25,-25],[25,-25],[25,25],[-25,25]]}];
    const results={},check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const run=(name,op,settings={})=>{
      const job=fabricate({stock:1,base:3,scale:1000,mode:"flat",actions:{road:op},...settings});
      const r=job.report;
      check(!r.errors.length,name+" "+r.errors.join());
      const holes=job.terrain.filter(s=>!fabInside(s.shape,0,0));
      const floor=job.stack.findLast(s=>fabInside(s.shape,0,0));
      const lowerMarks=job.stack.slice(0,-1).flatMap(s=>s.paths.filter(p=>["Engrave","Score"].includes(p.layer)));
      const facts={holes:holes.length,depth:holes.reduce((x,y)=>x+y.thickness,0),lowerMarks:lowerMarks.length,
        floor:floor?.id,components:job.inserts.length,ownership:r.ownership,layers:r.operations};
      results[name]=facts;
      check(fabInside(job.stack[0].shape,0,0),"Foundation damaged");
      if(settings.mode!=="count"){
        if(settings.floors?.road)check(lowerMarks.length&&lowerMarks.every(p=>floor.paths.includes(p)&&p.intent==="floor"),"Floor routing");
        else check(!lowerMarks.length,name+" buried marks");
      }
      return {job,...facts};
    };
    for(const stock of [1,2,3,5,1.5]){
      const t=run("engrave-"+stock,"engrave",{stock,reserve:2*stock});
      check(!t.depth&&t.job.stack.at(-1).paths.some(p=>p.feature==="road"),"Missing exposed road");
      const c=run("one-"+stock,"cut",{stock,reserve:3});
      check(c.holes===1&&c.depth===stock,"Wrong local cut");
    }
    for(const stock of [1,3]){
      const r=run("recess-"+stock,"recess",{stock,relief:{road:-3}});
      check(r.depth===3&&r.holes===3/stock,"Incorrect recess");
    }
    const mix=run("mixed","recess",{relief:{road:-3},overrides:{Terrain_02:{thickness:3}},floors:{road:true}});
    check(mix.depth===4&&mix.job.report.depths[0].min===-4,"Mixed stock rounding");
    const scored=run("score","score",{reserve:1});
    check(scored.job.terrain.at(-1).paths.some(p=>p.layer==="Score"&&p.feature==="road"),"Score missing");
    const off=run("ignore","ignore");
    check(!off.job.sheets.some(s=>s.paths.some(p=>p.feature==="road")),"Ignore failed");
    for(const op of ["part","insert"]){
      const r=run(op,op,{relief:{road:2},inlayGap:.2});
      check(r.components===1&&r.depth===(op==="insert"?2:0)&&r.job.inserts[0].bearing===100,"Component seating");
    }
    state.layers.find(l=>l.kind==="water").primitives=[{type:"poly",points:[[-12,-12],[12,-12],[12,12],[-12,12]]}];
    const water=run("water-cut","ignore",{treatment:"cut",reserve:3,stock:2});
    check(water.depth===2&&water.holes===1,"Water single cut");
    const safe=run("hidden-setting","ignore",{treatment:"engrave",cutBase:true});
    check(safe.depth===0,"Hidden option cut the base");
    state.layers.find(l=>l.kind==="water").primitives=[];
    finalizeTerrainGrid(Array.from({length:81},(_,i)=>i%9),9,"Ramp","custom");
    const ramp=run("slope","engrave",{mode:"count",count:5,datum:0,buildings:"omit"});
    check(ramp.job.terrain.filter(s=>s.paths.some(p=>p.feature==="road")).length>=3,"Missing exposed step");
    return results;
  },synthetic());
  await writeFile(out+'/surface-ownership.json',JSON.stringify(report,null,2));
  return Object.keys(report).length;
}
