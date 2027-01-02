import assert from 'node:assert/strict';
export async function crossingChecks(page){
 const result=await page.evaluate(async()=>{
  const r=parseOSMElements([],0,0,48),get=k=>r.layers.find(l=>l.kind===k);
  get('road').primitives.push({type:'polyline',widthM:6,points:[[-36,-27],[36,27]]});
  const raster={size:24,source:'esa',classes:new Uint8Array(576).fill(1)};
  get('green').primitives.push({type:'poly',treeCrown:true,canopy:true,points:[[20,-30],[22,-28],[22,-30]]});
  const work=await prepareGreenEvidence(raster,r.layers,48,'square');
  const equal=JSON.stringify(work)===JSON.stringify(clipGreenEvidence(raster.classes,24,r.layers,48,'square'));
  const ac=new AbortController(),pending=prepareGreenEvidence(raster,r.layers,48,'square',ac.signal);
  ac.abort();
  const cancelled=await pending.then(()=>false,e=>e.name==='AbortError');
  addEstimatedCover(r,raster,48,'square',ALL_SITE_FILTERS,work);
  const area=profiles=>profiles.reduce((s,f)=>s+f.reduce((a,q,i)=>a+(i?-1:1)*Math.abs(q.reduce((b,[x,y],j)=>b+x*q[(j+1)%q.length][1]-y*q[(j+1)%q.length][0],0))/2,0),0);
  const green=area(get('green').primitives.filter(p=>!p.treeCrown).map(cadFace));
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
  const draped=pixel();
  const checked=[];
  for(const zoom of [1.1,1.6,1.61,2.3]){
    state.zoom=zoom;
    const exposed=pixel();
    state.layers.find(l=>l.kind==='footpath').visible=false;
    const below=pixel();
    state.layers.find(l=>l.kind==='footpath').visible=true;
    if(exposed[2]<exposed[0]+80||below[0]<below[2]+80)throw Error('grade order at '+zoom);
    checked.push(zoom);
  }
  return {equal,cancelled,green,flat,draped,checked,road:area(paths.road),path:area(paths.footpath)};
 });
 console.log('Crossing',result);
 assert.ok(result.cancelled&&result.equal);
 assert.ok(Math.abs(result.green-(96*96-result.road))<.01);
 assert.ok(Math.abs(result.road-567.95246)<.01&&Math.abs(result.path-163.10583)<.01);
 for(const c of [result.flat,result.draped])assert.ok(c[2]>c[0]+80);
 return result;
}
