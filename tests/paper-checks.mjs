import assert from 'node:assert/strict';

export async function paperChecks(page){
 const result=await page.evaluate(async()=>{
  loadSampleSite();state.preserveCallouts=true;state.rimOutline=false;
  Object.assign(state,{calloutSide:'none',showShadows:false,explosion:0,yaw:0,pitch:2,zoom:1.58,panX:0,panY:0});
  Object.assign(state.terrain,{enabled:true,showMesh:true,drape:true,reliefScale:2,showContours:false});
  invalidateTerrainCaches();renderScene();
  const pixel=pen=>[...pen.getImageData(1,1,1,1).data];
  const white=pixel(ctx),snapshot=()=>lastCalloutHitAreas.map(({x,y,key})=>[key,+x.toFixed(3),+y.toFixed(3)]);
  // Independent interior test. Project all front-facing rim strips and
  // sample pixels at least 2 px inside. Internal foundation lines used to
  // leak through the skirt even with all other layers correctly masked.
  const W=canvas.width,H=canvas.height,scale=Math.min(W,H)*state.zoom/205;
  const mid=(state.terrain.maxM-state.terrain.minM)*.35*2/getMetersPerSlab();
  const data=ctx.getImageData(0,0,W,H).data;
  let leaks=0,probes=0;
  const py=(x,z)=>H/2+(project3D(x,48,z).y-project3D(0,0,mid).y)*scale;
  for(let i=0;i<W;i++){
    const x=(i+.5-W/2)/scale;if(Math.abs(x)>=46)continue;
    for(let j=Math.ceil(py(x,sampleTerrainSlabZ(x,48)))+3;j<py(x,-2.4)-3;j++){
      const a=(j*W+i)*4;probes++;
      if(Math.abs(data[a]-203)+Math.abs(data[a+1]-213)+Math.abs(data[a+2]-225)>8)leaks++;
    }
  }
  const current=typeof terrainRim==="function";
  if(!current)return {leaks,probes,white};
  let worst=0,vertices=0;
  for(const shape of ['square','circle']){
    state.siteClipShape=shape;
    const edges=terrainRim(true);
    edges.forEach((edge,i)=>{
      const end=edge.at(-1),start=edges[(i+1)%edges.length][0];
      worst=Math.max(worst,...end.map((v,k)=>Math.abs(v-start[k])));
      for(const [x,y,z] of edge){vertices++;worst=Math.max(worst,Math.abs(z-sampleTerrainSlabZ(x,y)));}
    });
  }
  Object.assign(state,{siteClipShape:'square',calloutSide:'right',pitch:32,yaw:35,explosion:18,
    labelLayout:null,calloutGroupOffset:{x:-.02,y:.01},calloutOffsets:{'road|Roads':{x:-.02,y:.003}}});
  state.terrain.drape=false;fitDrawing();renderScene();
  const open=snapshot();
  Object.assign(state,{explosion:0,pitch:24,yaw:156,zoom:.84});state.terrain.drape=true;renderScene();
  const assembled=snapshot(),hard=state.layers.find(l=>l.kind==='hardscape');
  hard.visible=false;renderScene();const hidden=snapshot();hard.visible=true;
  if(!cachedContours.length)throw Error("Lost contours");
  const plan=planDXF(cadPlan());
  Object.assign(state,{backgroundMode:'transparent',rimOutline:true,rimColor:'#bb8833'});renderScene();
  const alpha=pixel(ctx),out=[];renderScene(out);
  const svg=new DOMParser().parseFromString(out.join(''),'image/svg+xml');
  const sheet=paintSheet({layout:'plan',width:960,height:680,format:'png'});
  const bmp=await createImageBitmap(await new Promise(done=>sheet.toBlob(done)));
  const canvas2=document.createElement('canvas'),pen=canvas2.getContext('2d');pen.drawImage(bmp,0,0);bmp.close();
  const saved=JSON.stringify(state);parseAnyJSON(saved,'test.json');renderScene();
  const restored=snapshot(),savedMode=state.backgroundMode;
  const stable=planDXF(cadPlan())===plan;
  Object.assign(state,{backgroundMode:'custom',backgroundColor:'#016492'});renderScene();
  return {leaks,probes,vertices,worst,open,assembled,hidden,restored,white,alpha,png:pixel(pen),custom:pixel(ctx),savedMode,
   stable,fill:hard.fill,rect:!!svg.querySelector('svg > rect[width]:not([x])'),bad:!!svg.querySelector('parsererror'),ink:out.join('').includes('#bb8833')};
 });
 console.log('PAPER',JSON.stringify(result));
 assert.ok(result.probes>1000);assert.equal(result.leaks,0);
 assert.ok(result.vertices>150&&result.worst<1e-7);
 assert.deepEqual(result.open.map(r=>r[0].split('|')[0]),['building','rail','footpath','road','hardscape','green','beach','water']);
 assert.deepEqual(result.open,result.assembled);assert.deepEqual(result.open,result.restored);
 assert.deepEqual(result.hidden,result.open.filter(r=>!r[0].startsWith('hardscape')));
 assert.deepEqual(result.white,[255,255,255,255]);assert.deepEqual(result.custom,[1,100,146,255]);
 assert.equal(result.alpha[3]+result.png[3],0);assert.equal(result.savedMode,'transparent');
 assert.ok(!result.bad&&!result.rect&&result.ink&&result.stable);assert.equal(result.fill,'#e6d7b9');
 return result;
}
