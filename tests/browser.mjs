import {presentationChecks} from "./presentation-checks.mjs";
import {paperChecks} from "./paper-checks.mjs";
import {regionalChecks} from './regional-checks.mjs';
import {structureChecks} from './structure-checks.mjs';
import {crossingChecks} from './crossing-checks.mjs';
import {sidewallChecks} from './sidewall-checks.mjs';
import {terrainChecks} from './terrain-checks.mjs';
import {hardscapeChecks} from './hardscape-checks.mjs';
import {stabilityChecks} from "./stability-checks.mjs";
import {retrievalChecks} from "./retrieval-checks.mjs";
import {symbolChecks} from "./symbol-checks.mjs";
import {networkChecks} from './network-checks.mjs';
import {railChecks} from "./rail-checks.mjs";
import {ownershipChecks} from "./ownership-checks.mjs";
import {printChecks} from "./print-checks.mjs";
import {qualityChecks} from "./quality-checks.mjs";
import {interfaceChecks} from './interface-checks.mjs';
import {suiteChecks} from './suite-checks.mjs';
import {fabricationChecks} from './fabrication-checks.mjs';
import {outputChecks} from "./output-checks.mjs";
import {waterChecks} from './water-checks.mjs';
import {rendererChecks} from './renderer-checks.mjs';
import {workerChecks} from './worker-checks.mjs';
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium, firefox} from 'playwright';
import {synthetic} from './fixtures/synthetic.mjs';

const out=resolve('test-results');
await mkdir(out,{recursive:true});
const engine=process.env.BROWSER==='firefox'?firefox:chromium;
const browser=await engine.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{} )});
const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1,locale:'en-GB',timezoneId:'UTC',acceptDownloads:true});
const results={browser:browser.version(),fixtures:[],visual:[],checks:[]};
let mockSite=null,overpassRequests=0,failFirst=false;
await context.route(/^https?:\/\//,async route=>{
 const url=route.request().url();
 if(mockSite && url.includes('/interpreter')){
  overpassRequests++;
  if(failFirst && overpassRequests===1)return route.fulfill({status:503,body:'fixture failure',headers:{'access-control-allow-origin':'*'}});
  return route.fulfill({status:200,json:{elements:mockSite.elements},headers:{'access-control-allow-origin':'*'}});
 }
 // Offline by design: no rate-limited services, external fonts, or changing map tiles.
 return route.abort();
});
const errors=[];
async function open(file){
 const p=await context.newPage();
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',msg=>{if(msg.type()==='error'&&!/Failed to load resource|ERR_FAILED|NS_ERROR|NetworkError|CORS/i.test(msg.text()))errors.push(msg.text());});
 await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof state!=='undefined'&&[8,9].includes(state.layers.length)&&canvas.width>0);
 return p;
}
const layers=['Water','Beach','Green Space','Hardscape','Roads','Paths','Rails','Buildings'];
const fixture=synthetic();
const check=(name)=>{results.checks.push(name);console.log('PASS',name);};
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
async function load(p,f,shape='square'){
 return p.evaluate(({f,shape})=>{
  const start=performance.now();
  const parsed=parseOSMElements(f.elements,f.lat,f.lon,f.radius,shape);
  const parseMs=performance.now()-start;
  validateLayers(parsed.layers);
  const pts=parsed.layers.flatMap(l=>l.primitives.flatMap(q=>[...(q.points||[]),...(q.holes||[]).flat(),...(q.type==='line'?[[q.x1,q.y1],[q.x2,q.y2]]:[])]));
  const invalid=pts.filter(v=>!v.every(Number.isFinite)||Math.abs(v[0])>48.1||Math.abs(v[1])>48.1).length;
  const rings=parsed.layers.flatMap(l=>l.primitives.filter(p=>p.type==='poly'));
  for(const p of rings){
    if(!isSimpleRing(p.points)||!(p.holes||[]).every(h=>isSimpleRing(h)&&h.every(q=>pointInPoly(...q,p.points))))throw Error('Invalid face in '+f.name);
  }
  replaceSceneLayers(parsed.layers,f.name,{siteRadiusM:f.radius,siteClipShape:shape,geoLat:f.lat,geoLon:f.lon,diagramTitle:f.name,diagramSub:'Regression fixture',resetTerrain:true});
  Object.assign(state,{showShadows:false,explosion:0,theme:'vellum',yaw:40,pitch:32,calloutSide:'right',calloutArrange:'auto',fontFamily:'Arial, sans-serif'});
  fitDrawing();renderScene();
  const loadMs=performance.now()-start;
  const timings=[];for(let i=0;i<5;i++){const t=performance.now();renderScene();timings.push(performance.now()-t);}
  const svg=[];renderScene(svg);
  return {counts:parsed.counts,names:state.layers.map(l=>l.name),invalid,parseMs,loadMs,timings,svgValid:svg.join('').startsWith('<svg')&&!/\b(?:NaN|Infinity)\b/.test(svg.join('')),coverage:coverageNote(parsed.layers,f.radius,shape)};
 },{f,shape});
}
async function frame(p,scenario,camera){
 return p.evaluate(({scenario,camera})=>{
  // Match the immutable reference paper for the geometry comparison. Test default white separately.
  Object.assign(state,{backgroundMode:'custom',backgroundColor:'#f6f8fb'});
  if(scenario==='exploded'){state.terrain.enabled=false;state.explosion=36;}
  else if(scenario==='steep'){
   const N=17, h=Array.from({length:N*N},(_,i)=>20+100*Math.exp(-(((i%N)/(N-1)-.5)**2+(Math.floor(i/N)/(N-1)-.5)**2)*17));
   finalizeTerrainGrid(h,N,'Synthetic steep terrain', 'custom');state.terrain.enabled=true;state.terrain.drape=true;state.terrain.reliefScale=1.8;state.explosion=0;
  } else {state.terrain.enabled=false;state.explosion=0;}
  fitDrawing();
  // Compare geometry at the SAME framing. The new fit uses actual terrain
  // extrema instead of putting the maximum height at all four corners.
  if(camera)Object.assign(state,{...camera,panX:camera.panX+calloutGutter(viewport.clientWidth)/2});
  renderScene();
  const c=document.createElement('canvas');c.width=96;c.height=72;
  const x=c.getContext('2d');x.drawImage(canvas,0,0,96,72);return Array.from(x.getImageData(0,0,96,72).data);
 },{scenario,camera});
}
async function compareVisual(p,ref,name){
 const b=await frame(ref,name);
 const camera=await ref.evaluate(()=>({zoom:state.zoom,panX:state.panX-calloutGutter(viewport.clientWidth)/2,panY:state.panY}));
 const a=await frame(p,name,camera);
 let diff=0,changed=0;
 for(let i=0;i<a.length;i+=4){const d=(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3;diff+=d;if(d>25)changed++;}
 const mae=diff/(a.length/4),fraction=changed/(a.length/4);
 await p.locator('#axo-canvas').screenshot({path:resolve(out,name+'-current.png')});
 await ref.locator('#axo-canvas').screenshot({path:resolve(out,name+'-baseline.png')});
 results.visual.push({scenario:name,mae,changedFraction:fraction});
 assert.ok(mae<=5&&fraction<=.08,`Visual regression ${name}: MAE ${mae}, changed ${fraction}; inspect screenshots`);
 check('visual '+name);
}
async function download(p,fn,ext){
 const [d]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.evaluate(fn)]);
 assert.ok(d.suggestedFilename().endsWith(ext),d.suggestedFilename());
 const path=resolve(out,'test'+ext);await d.saveAs(path);
 const b=await readFile(path);assert.ok(b.length>100,ext+' empty');return b;
}
let page,reference;
try{
 page=await open('dist/AxoCAD.html');reference=await open('baseline/AxoCad_1.0.html');
 assert.match(await page.title(),/AxoCad/);
 await hardscapeChecks(page);check('eight and nine layer project migration, settings and CAD hardscape');
 const a=await load(page,fixture);await load(reference,fixture);
 assert.deepEqual(a.names,layers);assert.equal(a.invalid,0);assert(a.svgValid);
 const metrics=await page.evaluate(()=>{
  const area=(outer,holes=[])=>Math.abs(signedPolyArea(outer))-holes.reduce((s,h)=>s+Math.abs(signedPolyArea(h)),0);
  const m=getMetersPerSlab(), find=k=>k==='parking'?{primitives:state.layers.find(l=>l.kind==='hardscape').primitives.filter(p=>p.surfaceClass==='parking')}:state.layers.find(l=>l.kind===k);
  const polyArea=l=>l.primitives.filter(q=>q.type==='poly').reduce((s,p)=>s+area(p.points,p.holes),0)*m*m;
  const union=getUnifiedRoadSurfaces();
  return {nonempty:state.layers.filter(l=>l.kind!=='rail').every(l=>l.primitives.length>0),building:polyArea(find('building')),green:polyArea(find('green')),parking:polyArea(find('parking')),road:union.carriagePolys.reduce((s,p)=>s+area(p.outer,p.holes),0)*m*m,water:polyArea(find('water')),greenHoles:find('green').primitives.reduce((s,p)=>s+(p.holes||[]).length,0),pathCount:find('footpath').primitives.length,parkingCount:find('parking').primitives.length,roadBounds:union.carriagePolys.every(p=>p.outer.every(q=>q.every(Number.isFinite)&&Math.abs(q[0])<=48.2&&Math.abs(q[1])<=48.2))};
 });
 assert(metrics.nonempty,'all original analytic layers must be populated');
 assert(Math.abs(metrics.building-400)<1);
 assert(Math.abs(metrics.green-1500)<2&&metrics.greenHoles===1);
 assert(Math.abs(metrics.parking-500)<1&&metrics.parkingCount===1&&metrics.pathCount>0);
 assert(Math.abs(metrics.road-3776)<150&&metrics.roadBounds);
 assert(metrics.water>3000&&metrics.water<3700,'river + pond area: '+metrics.water);
 results.analytic=metrics;check('analytic area, width, courtyard hole and clipping');
 for(const name of ['assembled','exploded','steep'])await compareVisual(page,reference,name);
 await frame(page,'exploded');
 const before=await page.evaluate(()=>({rows:lastCalloutHitAreas.map(x=>({...x})),rect:viewport.getBoundingClientRect().toJSON()}));
 assert.equal(before.rows.length,7);
 const row=before.rows[3],x=before.rect.left+row.x+10,y=before.rect.top+row.y+10;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-30,y,{steps:5});await page.mouse.up();
 await page.waitForFunction(()=>Math.abs(state.calloutGroupOffset.x)>0);
 const after=await page.evaluate(()=>lastCalloutHitAreas.map(x=>({...x})));
 for(const [i,r] of after.entries()){assert.equal(r.key,before.rows[i].key);assert.ok(Math.abs(r.x-before.rows[i].x+30)<2);assert.ok(Math.abs(r.y-before.rows[i].y)<2);}
 const steps=after.slice(1).map((r,i)=>r.y-after[i].y);
 assert.ok(Math.max(...steps)-Math.min(...steps)<1);
 const one=after[2],ox=before.rect.left+one.x+12,oy=before.rect.top+one.y+12;
 await page.keyboard.down('Shift');
 await page.mouse.move(ox,oy);await page.mouse.down();await page.mouse.move(ox+17,oy+3,{steps:4});await page.mouse.up();
 await page.keyboard.up('Shift');
 await page.waitForFunction(()=>Object.keys(state.calloutOffsets).length===1);
 const individual=await page.evaluate(()=>{renderScene();return lastCalloutHitAreas.map(x=>({...x}));});
 for(let i=0;i<after.length;i++)assert.ok(Math.abs(individual[i].x-after[i].x-(i===2?17:0))<2);
 const saved=await page.evaluate(()=>JSON.stringify(state));
 await page.evaluate(saved=>{state.calloutGroupOffset={x:0,y:0};parseAnyJSON(saved,'fixture.json');},saved);
 assert.equal(await page.evaluate(()=>JSON.stringify(state.calloutGroupOffset)),JSON.stringify(JSON.parse(saved).calloutGroupOffset));
 assert.deepEqual(await page.evaluate(()=>state.calloutOffsets),JSON.parse(saved).calloutOffsets);
 check('group drag, individual override, even spacing and project round trip');
 await frame(page,'steep');
 for(const overlay of ['elevation','slope','aspect','flood','solar','wind']){
  const valid=await page.evaluate(overlay=>{state.analysisOverlay=overlay;renderScene();const svg=[];renderScene(svg);return svg.length>4&&!/\b(?:NaN|Infinity)\b/.test(svg.join(''));},overlay);
  assert(valid,overlay);
  await page.locator('#axo-canvas').screenshot({path:resolve(out,'analysis-'+overlay+'.png')});
 }
 check('all six analysis modes render');
 const section=await page.evaluate(()=>{
   state.showSection=true;state.sectionAngle=31;state.sectionOffset=2;renderScene();
   const svg=[];renderSectionProfile(lastSectionSeg,svg);state.showSection=false;
   return svg.join('');
 });
 assert.match(section,/<svg[^>]+>/);assert.match(section,/<\/svg>/);assert(!/NaN|Infinity/.test(section));
 check('section line and profile SVG');
 const slope=await page.evaluate(()=>{
  const N=11,cell=100/(N-1)*getMetersPerSlab();
  finalizeTerrainGrid(Array.from({length:N*N},(_,i)=>(i%N)*cell*.5),N,'Analytic 50% ramp','custom');
  const i=5*N+5;
  return {deg:cachedSlopeData.nodeSlopes[i],aspect:cachedSlopeData.nodeAspects[i],height:sampleTerrainM(0,0),expectedHeight:5*cell*.5};
 });
 assert(Math.abs(slope.deg-Math.atan(.5)*180/Math.PI)<.05&&Math.abs(slope.aspect-270)<.1&&Math.abs(slope.height-slope.expectedHeight)<.01);
 results.slope=slope;check('analytic slope, aspect and elevation');
 await frame(page,'steep');
 await page.evaluate(()=>{state.analysisOverlay='none';renderScene();document.getElementById('sel-png-scale').value='1';});
 const mesh=await page.evaluate(()=>{const m=buildUnified3DExportData();return {groups:m.groups.length,tris:m.groups.reduce((s,g)=>s+g.tris.length,0),valid:m.groups.every(g=>g.tris.every(t=>t.v.flat().every(Number.isFinite)&&t.n.every(Number.isFinite)))};});
 assert(mesh.groups>1&&mesh.tris>100&&mesh.valid);results.mesh=mesh;
 const svg=await download(page,()=>exportSVG(),'.svg');assert.match(svg.toString(),/<\/svg>/);assert(!/\b(?:NaN|Infinity)\b/.test(svg.toString()));
 const png=await download(page,()=>exportPNG(),'.png');assert.equal(png.subarray(1,4).toString(),'PNG');
 const geo=JSON.parse(await download(page,()=>exportGeoJSON(),'.geojson'));assert.equal(geo.type,'FeatureCollection');assert(geo.features.length>=8);
 const gltf=JSON.parse(await download(page,()=>exportGLTF(),'.gltf'));assert.equal(gltf.asset.version,'2.0');assert(gltf.meshes.length>0);
 const dxf=await download(page,()=>exportDXF(true),'.dxf');assert.match(dxf.toString(),/3DFACE/);
 const stl=await download(page,()=>exportBinarySTL(),'.stl');assert.equal(stl.length,84+50*stl.readUInt32LE(80));
 const objDownloads=[];
 const onDownload=d=>objDownloads.push(d);page.on('download',onDownload);
 await page.evaluate(()=>exportOBJandMTL());
 for(let i=0;i<100&&objDownloads.length<2;i++)await new Promise(r=>setTimeout(r,50));
 page.off('download',onDownload);
 assert.equal(objDownloads.length,2,'OBJ and MTL downloads');
 for(const d of objDownloads){const target=resolve(out,d.suggestedFilename());await d.saveAs(target);const content=await readFile(target,'utf8');assert.match(content,d.suggestedFilename().endsWith('.obj')?/^v /m:/^newmtl /m);}

 const dae=await download(page,()=>exportColladaDAE(),'.dae');assert.match(dae.toString(),/<\/COLLADA>/);
 check('presentation, GIS and CAD export signatures / finite mesh');
 for(const name of ['leicester','highlands','venice','manhattan','sydney']){
  const f=JSON.parse(await readFile(new URL('fixtures/'+name+'.json',import.meta.url)));
  const current=await load(page,f),base=await load(reference,f);
  assert.deepEqual(current.names,layers);assert.equal(current.invalid,0);assert(current.svgValid);
  const expected={leicester:['buildings','roads','footpaths','green','parking','water'],highlands:['footpaths','green','water'],venice:['buildings','footpaths','water','plazas'],manhattan:['buildings','roads','footpaths','green','water'],sydney:['buildings','footpaths','water','plazas']};
  for(const key of expected[name])assert(current.counts[key]>0,name+' missing '+key);
  const renderMs=median(current.timings),baseRenderMs=median(base.timings);
  results.fixtures.push({name,counts:current.counts,coverage:current.coverage,parseMs:current.parseMs,loadMs:current.loadMs,renderMs,baselineRenderMs:baseRenderMs});
  // Wide budgets avoid transient runner noise, but catch major regressions.
  assert(current.parseMs<3000&&current.loadMs<5000&&renderMs<100&&renderMs<Math.max(50,baseRenderMs*3));
  await page.locator('#axo-canvas').screenshot({path:resolve(out,name+'.png')});
  check('geography '+name);
 }
 const date=synthetic(-16.8,179.9998);
 const crossed=await load(page,date,'circle');
 assert.equal(crossed.invalid,0);assert.deepEqual(crossed.names,layers);assert(crossed.counts.buildings>0);
 assert(await page.evaluate(()=>longitudeIntervals(179.9,180.1).length===2));
 check('antimeridian and circular clip');
 const coast=await page.evaluate(()=>{
  const lat=0,lon=0,radius=120,point=(x,y)=>({lat:y/111320,lon:x/111320});
  const data=[{type:'way',id:1,tags:{natural:'coastline'},geometry:[point(0,-150),point(0,150)]},{type:'way',id:2,tags:{building:'yes'},geometry:[point(-85,-10),point(-65,-10),point(-65,10),point(-85,10),point(-85,-10)]}];
  const parsed=parseOSMElements(data,lat,lon,radius);
  const seas=parsed.layers[0].primitives.filter(p=>p.isCoastlineFill);
  return {count:seas.length,area:seas.reduce((n,p)=>n+Math.abs(signedPolyArea(p.points)),0)/9216,water:seas.some(p=>pointInPoly(24,0,p.points)),land:seas.some(p=>pointInPoly(-24,0,p.points))};
 });
 assert(coast.count===1&&Math.abs(coast.area-.5)<.01&&coast.water&&!coast.land,JSON.stringify(coast));
 results.coast=coast;check('directed coastline fills sea, not land');
 const cover=await page.evaluate(()=>{
  const N=24, a=new Uint8Array(N*N),b=new Uint8Array(N*N);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x;a[i]=b[i]=x<8?1:x<16?2:3;}
  for(let y=0;y<N;y++)b[y*N+10]=1;
  const result=parseOSMElements([],0,0,120);
  const fused=fuseClassifications({size:N,classes:a,source:'io'},{size:N,classes:b,source:'esa'});
  addEstimatedCover(result,fused,120,'square',ALL_SITE_FILTERS);
  const green=result.layers.find(l=>l.kind==='green'),water=result.layers.find(l=>l.kind==='water');
  return {conflict:fused.conflict,neutral:fused.classes[10]===0,green:green.primitives.length,water:water.primitives.length,estimates:[...green.primitives,...water.primitives].every(p=>p.estimatedCover&&p.sourceIds.length),noPaving:result.layers.find(l=>l.kind==='parking').primitives.length===0&&result.layers.find(l=>l.kind==='plaza').primitives.length===0};
 });
 assert(cover.conflict===24&&cover.neutral&&cover.green>0&&cover.water>0&&cover.estimates&&cover.noPaving);
 results.cover=cover;check('satellite fallback provenance, conflicts and unknown paving');
 const gapRecovery=await page.evaluate(()=>{
  const R=120,N=24,pt=(x,y)=>({lat:y/111320,lon:x/111320});
  const building=(id,x,y)=>({type:'way',id,tags:{building:'yes'},geometry:[pt(x,y),pt(x+12,y),pt(x+12,y+12),pt(x,y+12),pt(x,y)]});
  const primary=parseOSMElements([building(1,-80,-80)],0,0,R);
  const backup=parseOSMElements([building(2,-80,-80),building(3,50,-80)],0,0,R);
  for(const l of backup.layers)for(const p of l.primitives){p.sourceIds=['osm','tiles'];p.generalized=true;}
  const recovered=supplementMissingBuildings(primary,backup,R);
  const a=new Uint8Array(N*N).fill(1),b=a.slice();
  for(let y=0;y<N;y++)for(let x=N/2;x<N;x++)b[y*N+x]=0;
  const fused=fuseClassifications({size:N,classes:a,source:'io'},{size:N,classes:b,source:'esa'});
  addEstimatedCover(primary,fused,R,'square',ALL_SITE_FILTERS);
  const green=primary.layers.find(l=>l.kind==='green').primitives;
  const includes=(p,x,y)=>pointInPoly(x,y,p.points)&&!(p.holes||[]).some(h=>pointInPoly(x,y,h));
  const covered=(x,y)=>green.some(p=>includes(p,x,y));
  return {recovered,buildingCount:primary.layers.find(l=>l.kind==='building').primitives.length,
    greenCount:green.length,agreement:fused.agree,single:fused.single,
    holes:green.reduce((n,p)=>n+(p.holes||[]).length,0),
    originalBuildingMasked:!covered(-74*48/R,74*48/R),
    newBuildingMasked:!covered(56*48/R,74*48/R),
    noSeam:covered(0,0)&&covered(-1,0)&&covered(1,0),
    evidence:green.every(p=>p.coverageEvidence==='mixed'&&p.coverageResolutionM===10&&p.sourceIds.includes('io')&&p.sourceIds.includes('esa'))};
 });
 assert.equal(gapRecovery.recovered,1);assert.equal(gapRecovery.buildingCount,2);
 assert(gapRecovery.greenCount>0&&gapRecovery.holes>=2&&gapRecovery.originalBuildingMasked&&gapRecovery.newBuildingMasked&&gapRecovery.noSeam&&gapRecovery.evidence,JSON.stringify(gapRecovery));
 results.gapRecovery=gapRecovery;check('partial building recovery, satellite provenance seam and mapped exclusion');
 const northUp=await page.evaluate(()=>{
  const n=24,classes=new Uint8Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)classes[y*n+x]=y<n/2?2:1;
  const r=parseOSMElements([],0,0,120);
  addEstimatedCover(r,fuseClassifications({size:n,classes,source:'io'},null),120,'square',ALL_SITE_FILTERS);
  const contains=(kind,x,y)=>r.layers.find(l=>l.kind===kind).primitives.some(p=>pointInPoly(x,y,p.points));
  return contains('water',0,-24)&&!contains('water',0,24)&&contains('green',0,24)&&!contains('green',0,-24);
 });
 assert(northUp,'north-up satellite row order must agree with OSM latitude');check('north-up land/water raster alignment');


 const stress={name:'dense-stress',lat:0,lon:0,radius:500,elements:[]};
 let id=0;const ll=(x,y)=>({lat:y/111320,lon:x/111320});
 for(let y=-450;y<=450;y+=45)for(let x=-450;x<=450;x+=45)stress.elements.push({type:'way',id:++id,tags:{building:'yes',height:'10'},geometry:[ll(x,y),ll(x+18,y),ll(x+18,y+18),ll(x,y+18),ll(x,y)]});
 for(let k=-450;k<=450;k+=90){stress.elements.push({type:'way',id:++id,tags:{highway:'residential',width:'7'},geometry:[ll(k,-500),ll(k,500)]});stress.elements.push({type:'way',id:++id,tags:{highway:'footway',width:'2'},geometry:[ll(-500,k),ll(500,k)]});}
 const dense=await load(page,stress);
 results.stress={features:stress.elements.length,parseMs:dense.parseMs,loadMs:dense.loadMs,renderMs:median(dense.timings)};
 assert(dense.counts.buildings===441&&dense.invalid===0&&dense.loadMs<10000&&median(dense.timings)<250&&dense.svgValid);
 check('dense stress benchmark');
 await workerChecks(page,fixture,stress);check('worker parity, progressive batches, cancellation and blocked worker fallback');
 // Exercise actual fetch controller. First mirror fails, next serves frozen OSM;
 // raster/vector HTTP requests are blocked to force graceful detailed-only mode.
 mockSite=fixture;failFirst=true;overpassRequests=0;
 await page.evaluate(f=>{document.getElementById('osm-lat').value=f.lat;document.getElementById('osm-lon').value=f.lon;document.getElementById('osm-radius').value=f.radius;document.getElementById('chk-auto-dem').checked=false;},fixture);
 await page.evaluate(()=>fetchOSMData());
 assert(overpassRequests>=2);
 assert.match(await page.locator('#osm-status').innerText(),/Loaded/);
 assert.match(await page.locator('#osm-status').textContent(),/vector backup, .* satellite/);
 const previous=await page.evaluate(()=>JSON.stringify(state.layers));
 mockSite=null;
 await page.evaluate(()=>{document.getElementById('osm-lat').value='53';});
 await page.evaluate(()=>fetchOSMData());
 assert.equal(await page.evaluate(()=>JSON.stringify(state.layers)),previous);
 assert.match(await page.locator('#osm-status').innerText(),/preserved|retained/i);
 check('mirror fallback and total outage retains drawing');
 const precision=await page.evaluate(async()=>{
  const original=regionalDEM;
  try{
   state.geoLat=52.63;state.geoLon=-1.14;state.siteRadiusM=500;
   regionalDEM=async(region,lat,lon,dy,dx,n)=>Float32Array.from({length:n*n},(_,i)=>80+Math.floor(i/n)*.25);
   document.getElementById('auto-dem-grid').checked=true;
   const loaded=await fetchRealDEM();
   const t=state.terrain;
   const svg=[];t.enabled=true;state.analysisOverlay='slope';renderScene(svg);
   const good=loaded&&t.gridSize===65&&t.minM===80&&t.maxM===96&&sourceCredits([]).some(x=>x.includes('Environment Agency'))&&!/NaN|Infinity/.test(svg.join(''));
   const before=JSON.stringify(t.heightsM);
   regionalDEM=async()=>{activeDemRequestId++;return new Float32Array(65*65);};
   return good&&!await fetchRealDEM()&&JSON.stringify(t.heightsM)===before;
  }finally{regionalDEM=original;}
 });
 assert(precision);check('adaptive 65-grid rendering, regional attribution and stale DEM rejection');
 const paperPage=await open('dist/AxoCAD.html');results.paper=await paperChecks(paperPage);await paperPage.close();check('site wall, pinned labels and transparent paper');
 const composition=await open("dist/AxoCAD.html");results.composition=await presentationChecks(composition);await composition.close();check("sheet scale, centred labels, saved frames and visible corners");
 const edge=await open('dist/AxoCAD.html');results.sidewall=await sidewallChecks(edge);results.crossing=await crossingChecks(edge);results.structures=await structureChecks(edge);results.regional=await regionalChecks(edge);await edge.close();check('opaque front wall in Canvas, GPU, close view and circular sites');
 const folds=await open('dist/AxoCAD.html');results.terrain=await terrainChecks(folds);await folds.close();
 check('terrain folds, hidden features, draping area and height, graded bridge contacts and foundations');
 const gpuPage=await open('dist/AxoCAD.html');await load(gpuPage,fixture);
 results.renderer=await rendererChecks(gpuPage,out);
 check('terrain cache, export parity, small paths and unavailable WebGL fallback');
 if(results.renderer.active)check('WebGL 2 visual comparison'+(results.renderer.loss?' and context loss':''));
 else console.log('SKIP WebGL 2 context unavailable');
 await gpuPage.close();
 const waterPage=await open('dist/AxoCAD.html');
 results.waterReliability=await waterChecks(waterPage,out);
 await waterPage.close();
 check('Nairn source fusion, clipping, estuary seams, bridge and island safeguards, worker and export parity');
 const symbols=await open("dist/AxoCAD.html");results.symbols=await symbolChecks(symbols,out);await symbols.close();check("eight-layer sample, normal rail marks and unchanged physical geometry");
 const recovery=await open("dist/AxoCAD.html");results.recovery=await retrievalChecks(recovery);await recovery.close();check("Leicester recovery, tile retries, OS outage, attribution and project restoration");
 const stability=await open("dist/AxoCAD.html");results.stability=await stabilityChecks(stability,out);await stability.close();check("Leicester bridge, tile quantisation and fixed railway stations");
 const networks=await open("dist/AxoCAD.html");results.networks=await networkChecks(networks);await networks.close();check("abutments, width transitions, paths, grade and tunnels");
 const outputPage=await open("dist/AxoCAD.html");
 results.output=await outputChecks(outputPage);await outputPage.close();
 check("camera controls, tree visibility, sheet layouts, DWG readback, laser layers and DAE shells");
 const fabPage=await open('dist/AxoCAD.html');results.fabrication=await fabricationChecks(fabPage,out);await fabPage.close();
 check('1:1 DWG dimensions, physical mesh, sliced DEMs, CNC paths and six site packages');
 const rails=await open("dist/AxoCAD.html");results.railway=await railChecks(rails,out);await rails.close();check("Rails, legacy migration, rail decks, CAD readback and hybrid packages");
 const ownership=await open("dist/AxoCAD.html");results.ownership=await ownershipChecks(ownership,out);await ownership.close();check("Exposed operations and whole ply depth");
 const suitePage=await open('dist/AxoCAD.html');results.suite=await suiteChecks(suitePage);await suitePage.close();
 check('flat and hybrid relief, bank steps, stock, tiling, kerf, worker cancellation and 130 real sections');
 const qualityPage=await open("dist/AxoCAD.html");results.quality=await qualityChecks(qualityPage,out);await qualityPage.close();check("DEM local gap, acquisition report, save and reload");
 const printPage=await open("dist/AxoCAD.html");results.print=await printChecks(printPage,out);await printPage.close();check("3D printing, material beds, hybrid seats, key alignment and offline packages");
 const interfacePage=await open('dist/AxoCAD.html');await interfaceChecks(interfacePage,out);await interfacePage.close();
 check('studio navigation, stock assignment, phone layouts, worker downloads and batch changes');
 assert.deepEqual(errors,[],'uncaught browser errors');
 check('no unexpected browser errors');
}finally{
 results.errors=errors;
 await writeFile(resolve(out,'browser-report.json'),JSON.stringify(results,null,2)+'\n');
 await browser.close();
}
