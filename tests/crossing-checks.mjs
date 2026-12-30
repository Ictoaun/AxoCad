import assert from 'node:assert/strict';
export async function crossingChecks(page){
 const result=await page.evaluate(()=>{
  const r=parseOSMElements([],0,0,48),get=k=>r.layers.find(l=>l.kind===k);
  get('road').primitives.push({type:'polyline',widthM:6,points:[[-36,-27],[36,27]]});
  addEstimatedCover(r,{size:24,source:'esa',classes:new Uint8Array(576).fill(1)},48,'square',ALL_SITE_FILTERS);
  const area=profiles=>profiles.reduce((s,f)=>s+f.reduce((a,q,i)=>a+(i?-1:1)*Math.abs(q.reduce((b,[x,y],j)=>b+x*q[(j+1)%q.length][1]-y*q[(j+1)%q.length][0],0))/2,0),0);
  const green=area(get('green').primitives.map(cadFace));
  get('footpath').primitives.push({type:'polyline',widthM:2,points:[[0,-40],[0,40]]});
  replaceSceneLayers(r.layers,'Crossing',{siteRadiusM:48,siteClipShape:'square',resetTerrain:true});
  Object.assign(state,{pitch:90,explosion:0,calloutSide:'none',yaw:0,panX:0,panY:0,showShadows:false,zoom:1.6});
  for(const l of state.layers){
    const color=l.kind==='road'?'#ff0000':'#0000ff';
    if(['road','footpath'].includes(l.kind))Object.assign(l,{visible:true,customColor:true,color,fill:color});
  }
  const paths=cadTransport(state.layers,cadSitePlate());
  function pixel(){
   renderScene();
   return Array.from(ctx.getImageData(canvas.width>>1,canvas.height>>1,1,1).data);
  }
  const flat=pixel();
  finalizeTerrainGrid(Array(33*33).fill(1),33,'Crossing','custom');
  Object.assign(state.terrain,{enabled:true,drape:true,showMesh:true,showContours:false});
  invalidateTerrainCaches();invalidateRoadCache();
  return {green,flat,draped:pixel(),road:area(paths.road),path:area(paths.footpath)};
 });
 console.log('Crossing',result);
 assert.ok(Math.abs(result.green-(96*96-result.road))<.01);
 assert.ok(Math.abs(result.road-567.95246)<.01&&Math.abs(result.path-163.10583)<.01);
 for(const c of [result.flat,result.draped])assert.ok(c[2]>c[0]+80);
 return result;
}
