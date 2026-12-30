import assert from 'node:assert/strict';

export async function terrainChecks(page){
 const result=await page.evaluate(()=>{
 loadSampleSite();Object.assign(state,{explosion:0,calloutSide:"none",showShadows:false,showFlowPaths:false});
 Object.assign(state.terrain,{enabled:true,showMesh:true,drape:true,showContours:false});fitDrawing();renderScene();
 const layers=presentationLayers(),buckets=getDrapedGroundBuckets(layers,true),decks=visibleDecks(layers,true);
 const area=p=>Math.abs(signedPolyArea(p)),regions={};
 for(const {layer,p} of buckets.plan){
  const o=regions[layer.kind]??={plan:0,split:0,error:0,faces:0};
  o.plan+=area(p.points||p.outer)-(p.holes||[]).reduce((a,h)=>a+area(h),0);
  for(const poly of drapePieces(p,state.terrain.gridSize)){
    const c=poly.reduce(([x,y],[u,v])=>[x+u/poly.length,y+v/poly.length],[0,0]);
    const dz=sampleTerrainSlabZ(...c)-poly.reduce((z,q)=>z+sampleTerrainSlabZ(...q)/poly.length,0);
    o.split+=area(poly);o.faces++;o.error=Math.max(o.error,Math.abs(dz)*getMetersPerSlab());
  }
 }

 const areaErrors=Object.values(regions).map(s=>Math.abs(s.plan-s.split));
 const groundErrors=Object.values(regions).map(s=>s.error);
 const waterLevel=Math.max(...layers.find(l=>l.kind==='water').primitives[0].points.map(p=>sampleTerrainSlabZ(...p)));
 const grid=17;
 finalizeTerrainGrid(Array.from({length:grid**2},(_,i)=>{
   const y=100*Math.floor(i/grid)/(grid-1)-50;
   return Math.abs(y+33)*.75+.1*(i%grid);
 }),grid,'Sloping bridge approaches','custom');
 const spans=visibleDecks(layers,true).map(d=>{
   const contacts=d.abutments.flatMap(f=>f.slice(0,2));
   const [a,b]=d.members[0].points,x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
   return {gap:Math.max(...contacts.map(([x,y,z])=>Math.abs(d.heightAt(x,y)-z))),
     clearance:d.heightAt(x,y)-sampleTerrainSlabZ(x,y),
     floor:Math.min(...d.faces.flat().map(([x,y,z])=>z-sampleTerrainSlabZ(x,y)))};
 });
 const homes=layers.find(l=>l.kind==='building');
 const foundations=homes.primitives.flatMap(p=>{
   const mesh=buildExtrudedFaces(p,terrainBuildingDatum(p).max,1,true);
   conformBuildingWalls(mesh.walls,p);
   return mesh.walls.filter(f=>f.foundation).flatMap(f=>f.pts3.slice(0,-2).map(([x,y,z])=>Math.abs(z-sampleTerrainSlabZ(x,y))));
 });
 const n=17;finalizeTerrainGrid(Array.from({length:n*n},(_,i)=>Math.floor(i/n)===11?27:0),n,'Ridge','custom');
 Object.assign(state,{siteRadiusM:48,explosion:0,pitch:6,yaw:0,zoom:1.8,panX:0,panY:0,showShadows:false,analysisOverlay:'none'});
 Object.assign(state.terrain,{showMesh:true,enabled:true,drape:true,reliefScale:1,showContours:false});
 const road=state.layers.find(l=>l.kind==='road'),rail=state.layers.find(l=>l.kind==='rail'),home=state.layers.find(l=>l.kind==='building');
 for(const l of state.layers){l.visible=[rail,road,home].includes(l);l.customColor=true;}
 rail.color='#ff00ff';rail.primitives=[{type:'polyline',points:[[-36,-29],[36,-29]],widthM:3}];
 road.color=road.fill='#00dd00';road.primitives=[{type:'polyline',points:[[-35,-18],[35,-18]],widthM:6}];
 home.fill=home.color='#ff0000';home.primitives=[{type:'poly',h:6,points:[[-10,-12],[10,-12],[10,2],[-10,2]]}];
 invalidateTerrainCaches();invalidateRoadCache();
 const hidden=()=>{renderScene();let [r,g,b]=[0,0,0],data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
 for(let i=0;i<data.length;i+=4){if(data[i]>170&&data[i+1]<130){if(data[i+2]>150)b++;else r++}if(data[i]<110&&data[i+1]>160&&data[i+2]<110)g++;}
 return {building:r,road:g,rail:b}};

 const ridge=hidden();
 const svg=[];renderScene(svg);
 const ticks=svg.join('').includes('data-rail="sleepers"');
 const variants=[];
 for(const [projection,pitch,zoom,relief] of [['iso',2,1.1,1],['persp',5,1.8,1],['dim',8,1.9,2]]){
   Object.assign(state,{projection,pitch,zoom});state.terrain.reliefScale=relief;
   variants.push(hidden());
 }
 Object.assign(state,{projection:'iso',pitch:6,zoom:1.3});state.terrain.reliefScale=1;
 document.getElementById('chk-terrain-gpu').click();
 const gpu=hidden(),active=renderStats.gpuBatches>0;
 state.pitch=90;
 const plan=hidden();
 state.pitch=6;state.yaw=180;
 const reverse=hidden();
 return {ridge,variants,ticks,gpu,active,plan,reverse,spans,waterLevel,deckCount:decks.length,
   area:Math.max(...areaErrors),ground:Math.max(...groundErrors),foundation:Math.max(...foundations),contacts:foundations.length};
 });
 for(const v of [result.ridge,result.gpu,...result.variants])
   assert.deepEqual(v,{building:0,road:0,rail:0});
 assert.equal(result.ticks,false);
 assert(result.plan.building>0&&result.plan.road>0&&result.plan.rail>0&&result.reverse.rail>0);
 assert(result.contacts>0&&result.foundation<1e-8&&result.area<1e-7&&result.ground<1e-7);
 assert.equal(result.deckCount,3);assert.equal(result.spans.length,3);
 for(const v of result.spans)assert(v.gap<1e-8&&v.clearance>1&&v.floor>=-1e-8);
 assert.equal(result.waterLevel,0);
 return result;
}
