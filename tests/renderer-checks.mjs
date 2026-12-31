import assert from 'node:assert/strict';
import {resolve} from 'node:path';

export async function rendererChecks(page,out){
  const comparison=await page.evaluate(()=>{
    const t=state.terrain,N=33;
    const heights=Array.from({length:N*N},(_,i)=>40+8*Math.sin((i%N)*.2)+Math.floor(i/N)*.45);
    finalizeTerrainGrid(heights,N,'GPU comparison','custom');
    Object.assign(state,{explosion:0,zoom:1.1,pitch:34,projection:'iso',analysisOverlay:'none',showShadows:false});
    Object.assign(t,{enabled:true,drape:true,showMesh:true,showContours:false,showWireframe:false});
    const toggle=document.getElementById('chk-terrain-gpu');
    const raster=()=>ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const svg=()=>{const buffer=[];renderScene(buffer);return buffer.join('');};
    const png=()=>{
      const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;
      renderScene(null,{ctx:c.getContext('2d'),width:c.width,height:c.height,scale:1});
      return c.toDataURL();
    };
    const beforeSVG=svg(),beforePNG=png();
    const beforeCAD=JSON.stringify(buildUnified3DExportData().groups);
    renderScene();
    const cpu=raster(),hits=renderStats.terrainReuses;
    renderScene();
    const reused=renderStats.terrainReuses>hits;
    toggle.click();
    const active=renderStats.gpuBatches>0&&preferGPU;
    const gpu=raster();
    let sum=0,changed=0;
    for(let i=0;i<cpu.length;i+=4){
      const d=(Math.abs(cpu[i]-gpu[i])+Math.abs(cpu[i+1]-gpu[i+1])+Math.abs(cpu[i+2]-gpu[i+2]))/3;
      sum+=d;if(d>25)changed++;
    }
    const draws=renderStats.gpuBatches;
    const exact=beforeSVG===svg()&&beforePNG===png()&&beforeCAD===JSON.stringify(buildUnified3DExportData().groups);
    state.projection='persp';renderScene();state.projection='iso';
    t.showWireframe=true;renderScene();t.showWireframe=false;
    state.zoom=2;renderScene();state.zoom=1.1;
    const bypass=renderStats.gpuBatches===draws;
    renderScene();
    return {active,mae:sum*4/cpu.length,changed:changed*4/cpu.length,reused,exact,bypass,
      backend:document.getElementById('terrain-backend').textContent};
  });
  console.log('RENDER',JSON.stringify(comparison));
  assert.ok(comparison.exact&&comparison.bypass&&comparison.reused);
  assert.ok(comparison.mae<3&&comparison.changed<.04);
  await page.locator('#axo-canvas').screenshot({path:resolve(out,'terrain-optional.png')});
  if(comparison.active){
    const loss=await page.evaluate(()=>{
      const ext=terrainGPU.gl.getExtension('WEBGL_lose_context');
      if(!ext)return false;
      ext.loseContext();
      return true;
    });
    if(loss)await page.waitForFunction(()=>!preferGPU&&!document.getElementById('chk-terrain-gpu').checked);
    comparison.loss=loss;
  }
  const fallback=await page.evaluate(()=>{
    disableTerrainGPU();
    const old=HTMLCanvasElement.prototype.getContext;
    const toggle=document.getElementById('chk-terrain-gpu');
    try{
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        if(type==='webgl2')return null;
        return old.call(this,type,...args);
      };
      toggle.click();
      return !preferGPU&&!toggle.checked&&document.getElementById('terrain-backend').textContent==='Canvas'
        &&renderStats.terrainFaces>0;
    }finally{HTMLCanvasElement.prototype.getContext=old;}
  });
  assert.ok(fallback);
  const resolution=await page.evaluate(()=>{
    const N=65;
    finalizeTerrainGrid(Array.from({length:N*N},(_,i)=>Math.floor(i/N)),N,'Planar ramp','custom');
    state.zoom=.7;renderScene();
    const reduced=renderStats.terrainFaces;
    const topo=buildUnified3DExportData(getExportScaleConfig(),masterSite(),false,true).groups.find(g=>g.name==='Topography');
    state.analysisOverlay='slope';renderScene();
    const analysis=renderStats.terrainFaces;
    state.analysisOverlay='none';
    const old=HTMLCanvasElement.prototype.getContext;
    let recovered=false;
    try{
      drapedTextureCache=null;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        if(type==='2d'&&this.width===512&&this.height===512)return null;
        return old.call(this,type,...args);
      };
      renderScene();
      recovered=groundBucketCache.buckets.ready&&renderStats.terrainFaces===topo.tris.length;
    }finally{HTMLCanvasElement.prototype.getContext=old;}
    return {reduced,full:topo.tris.length,analysis,recovered};
  });
  assert.deepEqual(resolution,{reduced:156,full:7932,analysis:7932,recovered:true});
  comparison.resolution=resolution;
  const shortPath=await page.evaluate(()=>{
    state.terrain.enabled=false;
    const path=state.layers.find(l=>l.kind==='footpath');
    state.layers=[path];state.zoom=.1;state.siteRadiusM=2500;
    path.customColor=true;path.fill='#a12345';
    path.primitives=[{type:'polyline',points:[[0,0],[.02,.1],[.04,.1]],widthM:1.8}];
    const v=[];renderScene(v);
    const svg=v.join('');
    const metric=Number(svg.match(/stroke="#a12345" stroke-width="([0-9.]+)"/)?.[1]);
    return Math.abs(metric-1.8*Math.min(viewport.clientWidth,viewport.clientHeight)*.1/205/getMetersPerSlab())<.00002&&/<path d="M[^"]+ L[^"]+ L[^"]+" fill="none" stroke="#a12345"/.test(svg);
  });
  assert.ok(shortPath,'export lost subpixel path');
  comparison.water=await page.evaluate(()=>{
    const N=17;
    Object.assign(state,{panX:0,panY:0,zoom:1.1,pitch:89.5,yaw:0,siteRadiusM:120,
      calloutSide:'none',showSection:false,showWalkRings:false,showWind:false});
    state.layers=[{kind:'water',name:'Water',visible:true,customColor:true,
      fill:'#0080ff',color:'#0080ff',opacity:1,solidOnly:true,
      primitives:[{type:'poly',points:[[-45,-45],[45,-45],[45,45],[-45,45]]}]}];
    finalizeTerrainGrid(Array(N*N).fill(10),N,'Continuous water','custom');
    Object.assign(state.terrain,{enabled:true,drape:true,showMesh:true,showContours:false});
    return [1,2,4].map(scale=>{
      const image=document.createElement('canvas');
      image.width=720*scale;image.height=600*scale;
      const pen=image.getContext('2d',{alpha:false});
      renderScene(null,{ctx:pen,width:720,height:600,scale});
      const pixels=pen.getImageData(300*scale,240*scale,120*scale,120*scale).data;
      let changed=0,total=0;
      for(let i=0;i<pixels.length;i+=4){
        const d=Math.max(pixels[i],Math.abs(pixels[i+1]-128),255-pixels[i+2]);
        total+=d;if(d>12)changed++;
      }
      return {scale,mae:4*total/pixels.length,changed:4*changed/pixels.length};
    });
  });
  console.log('WATER',JSON.stringify(comparison.water));
  for(const sample of comparison.water)assert.ok(sample.mae<2&&sample.changed<.01,'visible water seams at '+sample.scale+'x');
  return comparison;
}
