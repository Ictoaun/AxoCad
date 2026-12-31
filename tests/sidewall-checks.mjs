import assert from 'node:assert/strict';

// From this azimuth every ray through the sample window first meets the
// opaque front wall. A rising plane carries green almost to the site edge.
export async function sidewallChecks(page){
 const result=await page.evaluate(()=>{
  loadSampleSite();
  Object.assign(state,{showShadows:false,showFlowPaths:false,analysisOverlay:'none',calloutSide:'none',
    siteRadiusM:48,panX:0,panY:0,pitch:2,zoom:1.5,yaw:0,explosion:0,projection:'iso',theme:'vellum'});
  const n=33;
  finalizeTerrainGrid(Array.from({length:n*n},(_,i)=>Math.floor(i/n)) ,n,'Opaque rim','custom');
  Object.assign(state.terrain,{enabled:true,drape:true,showMesh:true,reliefScale:1,showContours:false});
  for(const l of state.layers){
    l.visible=l.kind==='green';
    if(l.visible)Object.assign(l,{customColor:true,fill:'#00ff00',color:'#00ff00',primitives:[{type:'poly',points:buildClipPolygon(46,'square')}]});
  }
  invalidateTerrainCaches();invalidateRoadCache();
  const probe=()=>{
   renderScene();
   const {width:w,height:h}=canvas,s=Math.min(w,h)*state.zoom/205;
   const {data}=ctx.getImageData(Math.floor(w/2-6*s),Math.floor(h/2-4*s),Math.floor(12*s),Math.floor(8*s));
   let leaked=0,green=0;
   for(let k=0;k<data.length;k+=4){
     if(data[k+1]-data[k]>80)green++;
     if(Math.abs(data[k]-203)+Math.abs(data[k+1]-213)+Math.abs(data[k+2]-225)>8)leaked++;
   }
   return {pixels:data.length/4,leaked,green};
  };
  const canvasView=probe();
  state.siteClipShape='circle';const circle=probe();
  const toggle=document.getElementById('chk-terrain-gpu');
  toggle.click();const gpu=probe(),active=preferGPU;
  state.zoom=2.4;
  const vector=probe();
  state.pitch=90;const top=probe();
  return {canvasView,circle,gpu,active,vector,top};
 });
 console.log('SIDEWALL',JSON.stringify(result));
 for(const name of ['canvasView','circle','gpu','vector'])assert.equal(result[name].leaked,0,name);
 assert.equal(result.top.green,result.top.pixels);
 return result;
}
