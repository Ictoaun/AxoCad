import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';

export async function waterChecks(page,out){
  const fixture=JSON.parse(gunzipSync(await readFile(new URL('./fixtures/nairn.json.gz',import.meta.url))));
  const result=await page.evaluate(async f=>{
    const contains=(p,x,y)=>p.type==='poly'&&pointInPoly(x,y,p.points)&&!(p.holes||[]).some(h=>pointInPoly(x,y,h));
    const water=r=>r.layers.find(l=>l.kind==='water').primitives;
    const poly=(x0,y0,x1,y1)=>({type:'poly',points:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],holes:[]});
    function valid(p){
      return p.type!=='poly'||(isSimpleRing(p.points)&&p.points.every(q=>q.every(Number.isFinite)&&q.every(v=>Math.abs(v)<=48.001))&&
        (p.holes||[]).every(h=>isSimpleRing(h)&&h.every(q=>pointInPoly(...q,p.points))));
    }
    // Reproducible sub-cell bank transitions that left gaps in v1.3.0.
    let bankGaps=0,islandWet=false;
    for(let i=0;i<10;i++){
      const edge=-4.02+i*.015,bank=poly(edge,-8,25,8);
      bank.holes=[poly(2,-3,8,3).points];
      const buffers=buildBufferedWaterwayAreas([{points:[[-40,0],[20,0]],widthM:11}],680,'square',[bank]);
      for(let x=edge-.3;x<edge+.3;x+=.005)if(![bank,...buffers].some(p=>contains(p,x,0)))bankGaps++;
      islandWet ||= buffers.some(p=>contains(p,5,0));
    }
    // Genuine buffered MVT shape: clip crosses both arms, outside connector
    // must not be reconstructed across the owned tile.
    const u=[[900,1000],[1200,1000],[1200,-300],[2900,-300],[2900,1000],[3200,1000],[3200,-600],[900,-600],[900,1000]];
    const mvtRing=r=>signedPolyArea(r)>0?r:[...r].reverse();
    const tile={z:14,x:8015,y:4970,layers:[{name:'water',extent:4096,features:[{type:3,properties:{class:'river'},parts:[mvtRing(u)]}]}]};
    const ll=([x,y])=>[(tile.x+x/4096)/2**14*360-180,Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+y/4096)/2**14)))*180/Math.PI];
    const [lon,lat]=ll([2048,2048]),R=1000;
    const slab=q=>{const [lo,la]=ll(q);return [(lo-lon)*111320*Math.cos(lat*Math.PI/180)*48/R,-(la-lat)*111320*48/R];};
    const pieces=water(parseOSMElements(tilesToElements([tile]),lat,lon,R,'square'));
    const tileClip={count:pieces.length,valid:pieces.every(valid),left:pieces.some(p=>contains(p,...slab([1050,500]))),
      right:pieces.some(p=>contains(p,...slab([3050,500]))),gap:pieces.some(p=>contains(p,...slab([2048,500])))};
    const outer=mvtRing([[500,-500],[3500,-500],[3500,3500],[500,3500],[500,-500]]);
    const cutHole=mvtRing([[1700,-200],[2400,-200],[2400,1500],[1700,1500],[1700,-200]]).reverse();
    const insideHole=mvtRing([[900,1900],[1500,1900],[1500,2500],[900,2500],[900,1900]]).reverse();
    tile.layers[0].features[0].parts=[outer,cutHole,insideHole];
    const notched=water(parseOSMElements(tilesToElements([tile]),lat,lon,R,'square'));
    const holeClip={valid:notched.length>0&&notched.every(valid),wet:notched.some(p=>contains(p,...slab([2800,1200]))),
      notch:notched.some(p=>contains(p,...slab([2000,500]))),island:notched.some(p=>contains(p,...slab([1200,2200])))};
    // Source evidence beneath a bridge may survive, but ordinary at-grade
    // roads, unmapped cells and mapped islands must not be flooded.
    const R2=120,point=(x,y)=>({lon:x/111320,lat:y/111320});
    const mkRoad=(id,x,bridge)=>({id,type:'way',tags:{highway:'residential',width:'8',...(bridge?{bridge:'yes'}:{})},
      geometry:[point(x,-80),point(x,80)]});
    const make=()=>{const r=parseOSMElements([mkRoad(1,0,true),mkRoad(2,50,false)],0,0,R2);
      const bank=poly(-40,-10,-20,10);bank.holes=[poly(-34,-3,-30,3).points];water(r).push(bank);return r;};
    const primary=make(),backup=parseOSMElements([],0,0,R2);
    water(backup).push(poly(-40,-8,35,8));fuseVectorSurfaces(primary,backup,R2,'square',ALL_SITE_FILTERS);
    const vectorBridge={wet:water(primary).some(p=>contains(p,0,0)),atGrade:water(primary).some(p=>contains(p,20,0)),island:water(primary).some(p=>contains(p,-32,0)),unknown:water(primary).some(p=>contains(p,40,0))};
    const satellite=make(),size=24,classes=new Uint8Array(size*size);
    for(let r=10;r<14;r++)for(let c=9;c<21;c++)classes[r*size+c]=2;
    addEstimatedCover(satellite,fuseClassifications({size,classes,source:'io'},null),R2,'square',ALL_SITE_FILTERS);
    const conflicting=make(),conflictClasses=new Uint8Array(size*size);
    for(let r=10;r<14;r++)for(let c=2;c<21;c++)conflictClasses[r*size+c]=2;
    addEstimatedCover(conflicting,{size,classes:conflictClasses,source:'io'},R2,'square',ALL_SITE_FILTERS);
    const conflictWithheld=water(conflicting).length===1;
    const duplicate=make(),duplicateBackup=parseOSMElements([],0,0,R2);
    water(duplicateBackup).push(poly(-41,-11,-19,11));
    fuseVectorSurfaces(duplicate,duplicateBackup,R2,'square',ALL_SITE_FILTERS);
    const duplicateWithheld=water(duplicate).length===1;
    const satelliteBridge={wet:water(satellite).some(p=>contains(p,0,0)),atGrade:water(satellite).some(p=>contains(p,20,0)),island:water(satellite).some(p=>contains(p,-32,0)),unknown:water(satellite).some(p=>contains(p,40,0))};
    // The actual Nairn request, with complete frozen OSM response, all four
    // original PBF tiles and both 10 m classification products.
    const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0));
    const tiles=f.vector.tiles.map(({z,x,y,base64})=>({z,x,y,layers:readMVT(bytes(base64))}));
    const raster=async source=>{
      const bmp=await createImageBitmap(new Blob([bytes(f.raster[source].base64)],{type:'image/png'}));
      const canvas=document.createElement('canvas');canvas.width=bmp.width;canvas.height=bmp.height;
      const pen=canvas.getContext('2d');pen.drawImage(bmp,0,0);bmp.close();
      return {size:canvas.width,source,classes:classifyRaster({size:canvas.width,pixels:pen.getImageData(0,0,canvas.width,canvas.height).data},source==='io'?IO_PALETTE:ESA_PALETTE)};
    };
    const fused=fuseClassifications(await raster('io'),await raster('esa'));
    const nairn=[],radiusViews=[];
    for(const radius of [340,500,f.radius])for(const shape of ['square','circle']){
      const gridSize=Math.round(fused.size*radius/f.radius);
      const crop=arr=>{const out=new Uint8Array(gridSize*gridSize);for(let y=0;y<gridSize;y++)for(let x=0;x<gridSize;x++){
        const cx=Math.floor((x+.5-gridSize/2)*radius/f.radius*fused.size/gridSize+fused.size/2);
        const cy=Math.floor((y+.5-gridSize/2)*radius/f.radius*fused.size/gridSize+fused.size/2);
        out[y*gridSize+x]=arr[cy*fused.size+cx];}return out;};
      const cover={...fused,size:gridSize,classes:crop(fused.classes),origin:crop(fused.origin)};
      const t=performance.now(),args=[f.elements,f.lat,f.lon,radius,shape];
      const parsed=parseOSMElements(...args),direct=water(parsed).slice(),parseMs=performance.now()-t;
      const worker=await processSiteInWorker(args,new AbortController().signal);
      const parity=JSON.stringify(worker)===JSON.stringify(parsed);
      const start=performance.now();
      fuseVectorSurfaces(parsed,makeVectorResult(tiles,f.lat,f.lon,radius,shape),radius,shape,ALL_SITE_FILTERS);
      addEstimatedCover(parsed,cover,radius,shape,ALL_SITE_FILTERS);
      const fusionMs=performance.now()-start;
      validateLayers(parsed.layers);
      const areas=water(parsed),inside=(x,y)=>areas.some(p=>contains(p,x,y));
      const additions=areas.filter(p=>!direct.includes(p)&&p.estimatedCover);
      const directPreserved=direct.every(p=>areas.includes(p));
      const fallbackArea=additions.reduce((a,p)=>a+waterFaceArea(p)*(radius/48)**2,0);
      const satelliteArea=additions.filter(p=>p.waterType==='satellite-classified water').reduce((a,p)=>a+waterFaceArea(p)*(radius/48)**2,0);
      const river=f.elements.find(e=>e.tags?.name==='River Nairn'&&e.tags?.waterway==='river');
      const to=g=>[(g.lon-f.lon)*111320*Math.cos(f.lat*Math.PI/180)*48/radius,-(g.lat-f.lat)*111320*48/radius];
      let riverSamples=0,riverGaps=0;
      for(let i=1;i<river.geometry.length;i++){
        const a=to(river.geometry[i-1]),b=to(river.geometry[i]),n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])*radius/48/.25);
        if(Math.min(...[a,b].map(p=>Math.max(...p.map(Math.abs))))>70)continue;
        for(let j=0;j<n;j++){
          const p=a.map((v,k)=>v+(b[k]-v)*j/n);
          if(Math.max(...p.map(Math.abs))>=47.9||shape==='circle'&&Math.hypot(...p)>=47.7)continue;
          riverSamples++;if(!inside(...p))riverGaps++;
        }
      }
      // Sample across the confluence, beyond the end of the OSM line.
      // These are cartographic width checks, not a survey of the banks.
      const mouth=to(river.geometry.at(-1)),wetMouth=(t,w)=>direct.some(p=>contains(p,
        mouth[0]+(.478*t+.878*w)*48/radius,mouth[1]+(-.878*t+.478*w)*48/radius));
      let dryMouth=0;
      for(let t=4;t<=48;t++)for(let w=-4;w<=4;w++)if(radius===f.radius&&!wetMouth(t,w))dryMouth++;
      nairn.push({radius,shape,dryMouth,parity,parseMs,fusionMs,directPreserved,fallbackArea,satelliteArea,riverSamples,riverGaps,sea:direct.filter(p=>p.isCoastlineFill).length,
        valid:areas.every(valid),count:areas.length,buildings:parsed.counts.buildings,provenance:areas.some(p=>p.estimatedCover&&p.sourceIds?.includes('io')&&p.sourceIds?.includes('esa')),
        layers:parsed.layers.map(l=>l.name)});
      if(shape==='square'){
        replaceSceneLayers(parsed.layers,'Nairn water regression',{siteRadiusM:radius,siteClipShape:shape,geoLat:f.lat,geoLon:f.lon,resetTerrain:true});
        state.layers.forEach(l=>l.visible=l.kind==='water');
        Object.assign(state,{showShadows:false,explosion:0,pitch:35,projection:'iso',calloutSide:'none'});
        for(const yaw of [0,90,180])for(const zoom of [.3,2]){
          Object.assign(state,{yaw,zoom});const svg=[];renderScene(svg);
          radiusViews.push(svg.length>0&&!/\b(?:NaN|Infinity)\b/.test(svg.join('')));
        }
      }
    }
    // Rendering and full-resolution export on real fused water shapes.
    Object.assign(state,{showShadows:false,explosion:0,pitch:35,yaw:40,analysisOverlay:'none',projection:'iso',calloutSide:'none'});
    state.layers.forEach(l=>l.visible=l.kind==='water');
    const N=65;
    finalizeTerrainGrid(Array.from({length:N*N},(_,i)=>15+Math.floor(i/N)*.25+2*Math.sin(i%N*.2)),N,'Synthetic Nairn terrain','custom');
    Object.assign(state.terrain,{enabled:true,drape:true,showMesh:true,showWireframe:false,showContours:false});
    fitDrawing();renderScene();
    const svg=()=>{const out=[];renderScene(out);return out.join('');};
    const cameraSweep=[];
    for(const yaw of [0,40,90,180,270])for(const zoom of [.25,1,4]){
      Object.assign(state,{yaw,zoom});const v=svg();cameraSweep.push(v.startsWith('<svg')&&!/\b(?:NaN|Infinity)\b/.test(v));
    }
    Object.assign(state,{yaw:40});fitDrawing();renderScene();
    const originalSVG=svg(),mesh=buildUnified3DExportData(),waterMesh=mesh.groups.find(g=>g.name==='Water');
    const meshValid=!!waterMesh?.tris.length&&waterMesh.tris.every(t=>t.v.flat().every(Number.isFinite)&&t.n.every(Number.isFinite));
    const canvasPixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const toggle=document.getElementById('chk-terrain-gpu');
    toggle.click();renderScene();
    const gpu=preferGPU&&renderStats.gpuBatches>0,pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let diff=0,changed=0;for(let i=0;i<pixels.length;i+=4){
      const d=(Math.abs(pixels[i]-canvasPixels[i])+Math.abs(pixels[i+1]-canvasPixels[i+1])+Math.abs(pixels[i+2]-canvasPixels[i+2]))/3;
      diff+=d;if(d>25)changed++;
    }
    const exportParity=originalSVG===svg()&&JSON.stringify(mesh.groups)===JSON.stringify(buildUnified3DExportData().groups);
    if(preferGPU)toggle.click();
    return {bankGaps,islandWet,tileClip,holeClip,vectorBridge,satelliteBridge,conflictWithheld,duplicateWithheld,cameraSweep,radiusViews,nairn,renderer:{gpu,mae:diff*4/pixels.length,changed:changed*4/pixels.length,
      projected:mesh.groups.filter(g=>g.name==='Water'||g.name==='Topography').reduce((sum,g)=>sum+g.tris.reduce((a,t)=>a+Math.abs(signedPolyArea(t.v)),0),0)/(getMetersPerSlab()**2),
      exportParity,meshValid,waterTriangles:waterMesh?.tris.length,terrainTriangles:mesh.groups.find(g=>g.name==='Topography')?.tris.length,
      svgValid:originalSVG.startsWith('<svg')&&!/\b(?:NaN|Infinity)\b/.test(originalSVG)}};
  },fixture);
  console.log('WATER RELIABILITY',JSON.stringify(result));
  await writeFile(resolve(out,'water-reliability.json'),JSON.stringify(result,null,2)+'\n');
  assert.equal(result.bankGaps,0);assert.equal(result.islandWet,false);
  assert.deepEqual(result.tileClip,{count:2,valid:true,left:true,right:true,gap:false});
  assert.deepEqual(result.holeClip,{valid:true,wet:true,notch:false,island:false});
  for(const k of ['vectorBridge','satelliteBridge'])assert.deepEqual(result[k],{wet:true,atGrade:false,island:false,unknown:false});
  assert.ok(result.conflictWithheld&&result.duplicateWithheld&&result.cameraSweep.every(Boolean)&&result.radiusViews.length===18&&result.radiusViews.every(Boolean));
  for(const r of result.nairn){
    assert.equal(r.dryMouth,0);
    assert.ok(r.parity&&r.valid&&r.directPreserved);
    assert.deepEqual(r.layers,['Water','Beach','Green Space','Plaza','Car parks','Paths','Roads','Rails','Buildings']);
    assert.ok(r.riverSamples>400&&r.riverGaps===0,JSON.stringify(r));
    if(r.radius===680&&r.shape==='square')assert.equal(r.fallbackArea,0);
    assert.equal(r.satelliteArea,0,JSON.stringify(r));
    assert.ok(r.parseMs<5000&&r.fusionMs<10000,'Nairn processing budget');
  }
  const render=result.renderer;
  assert.ok(render.exportParity&&render.meshValid&&render.svgValid&&render.terrainTriangles>0&&Math.abs(render.projected-96*96)<.01);
  assert.ok(render.mae<3&&render.changed<.04);
  await page.locator('#axo-canvas').screenshot({path:resolve(out,'nairn-water-terrain.png')});
  return result;
}
