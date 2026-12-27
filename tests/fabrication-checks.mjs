import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {DwgReader} from '@node-projects/acad-ts';
import {unzipSync,strFromU8} from 'fflate';
import {resolve} from 'node:path';
import {synthetic} from './fixtures/synthetic.mjs';

export async function fabricationChecks(page,out){
  const report=await page.evaluate(async f=>{
    const parsed=parseOSMElements(f.elements,f.lat,f.lon,f.radius,'square');
    replaceSceneLayers(parsed.layers,f.name,{siteRadiusM:f.radius,siteClipShape:'square',resetTerrain:true});
    const layer=k=>state.layers.find(l=>l.kind===k),id=k=>document.getElementById(k);
    const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    layer('building').primitives=[{type:'poly',h:4,points:box(0,0,4,8),holes:[box(1,1,1,3)]}];
    layer('water').primitives=[{type:'poly',points:box(-8,15,16,22),holes:[box(-4,20,8,5)]}];
    const dimensions=()=>{
      const p=cadPlan(),b=p.paths.find(p=>p.layer==='Buildings');
      return [p.units,...faceBounds(b)];
    };
    const long=Array.from({length:4234},(_,k)=>[k,Math.sin(k)]);
    const segments=dwgProfiles({paths:[{points:long,closed:true,layer:"C-ROAD"}]});
    const edges=segments.flatMap(p=>p.points.slice(1).map((q,i)=>cadEdge(p.points[i],q)));
    if(edges.length!==long.length||long.some((v,i)=>cadEdge(v,long[(i+1)%long.length])!==edges[i]))throw Error("DWG chain lost a segment");
    let blocked=false;
    try{dwgProfiles({paths:[{points:long,closed:true,layer:"Cut"}]});}catch{blocked=true;}
    if(!blocked)throw Error("Cut profile split");
    const m=dimensions();
    id('sel-export-scale').value='1:1mm';
    const mm=dimensions(),plan=cadPlan(),a=planDXF(plan),model=cadModel(),first=planDXF(model);
    const bytes=Array.from(await encodeDWG(plan));
    Object.assign(state,{heightScale:4,roadWidthScale:1.5,zoom:.2,yaw:145,explosion:87});
    const invariant=a===planDXF(cadPlan())&&first===planDXF(cadModel());
    const check=checkCAD(model);
    if(!plan.layers.some(l=>l[0]==="C-ROAD"))throw Error("Missing road outlines");
    const grid=fn=>{
      finalizeTerrainGrid(Array.from({length:81},(_,i)=>fn(i%9-4,Math.floor(i/9)-4)),9,'Analytic','custom');
      state.terrain.enabled=true;state.terrain.reliefScale=4;
    };
    grid((x,y)=>Math.abs(x)+Math.abs(y));
    const depression=sliceDEM(1.2,cadSitePlate());
    grid((x,y)=>Math.max(0,3-Math.abs(Math.abs(x)-2)-Math.abs(y)));
    const peaks=sliceDEM(2,cadSitePlate());
    grid(x=>4+x);
    const job=fabricate({datum:0,scale:500,stock:3,depth:3,treatment:'insert',registration:true,buildings:'parts'});
    const pinned=fabricate({datum:0,pin:2,registration:true});
    const noBase=fabricate({datum:0,pin:2,base:0});
    if(pinned.report.pilotCentresMm.length!==2||noBase.report.pilotCentresMm.length||pinned.report.errors.length)
      throw Error("Registration error "+JSON.stringify(pinned.report.errors));
    for(const [u,v] of pinned.report.pilotCentresMm){
      if(pinned.stack.slice(0,3).map(s=>Number(fabInside(s.shape,u/5,-v/5))).join("")!=="001")throw Error("Uncovered pilot");
    }
    const cuts=job.terrain.map(s=>Math.min(...s.paths.filter(p=>p.layer==='Cut').flatMap(p=>p.points.map(q=>q[0]))));
    const road=job.terrain.map(s=>s.paths.filter(p=>p.layer==='Engrave'&&p.points.every(q=>Math.abs(q[1]-8)<1e-4)).reduce((v,p)=>v+Math.abs(p.points[0][0]-p.points[1][0]),0));
    const area=fabArea(job.inserts.flatMap(s=>s.shape));
    const stack=job.stack;
    const solid=fabArea(stack[0].shape);
    const island=job.terrain.filter(s=>fabInside(s.shape,0,22)).length;
    const pocket=job.terrain.filter(s=>fabInside(s.shape,0,18)).length;
    const merged=buildUnified3DExportData().groups.filter(g=>g.allowMerge);
    const validMerges=merged.every(g=>g.faces.every(f=>new Set(f.v.map(cadKey)).size===f.v.length));
    const trip=p=>Math.abs(signedPolyArea(p.v));
    const areaError=Math.max(...merged.map(g=>Math.abs(g.tris.reduce((v,t)=>v+trip(t),0)-g.faces.reduce((v,t)=>v+trip(t),0))));
    const objBefore=downloadBlob;let obj;
    try{
      id("obj-individual").checked=true;
      downloadBlob=(s,file)=>{if(file.endsWith(".obj"))obj=s;};
      exportOBJandMTL();
      await new Promise(r=>setTimeout(r,350));
    }finally{downloadBlob=objBefore;}
    const individual=obj.includes("o Building_1");
    const double=uniqueStrokes();let length=0;
    const emit=(a,b)=>length+=Math.hypot(a[0]-b[0],a[1]-b[1]);
    double([0,0],[6,0],emit);double([10,0],[2,0],emit);double([0,0],[10,0],emit);
    const invalid=checkCAD({...plan,paths:[{layer:'Cut',points:[[0,0],[1,1],[1,1]],closed:false},
      {layer:'Cut',points:[[0,0],[1,1],[1,0],[0,1]],closed:true},{layer:'Cut',points:[[NaN,0],[0,1]]}]});
    const t=siteTerrainMesh(),terrainArea=t.triangles.reduce((a,v)=>a+Math.abs(signedPolyArea(v)),0);
    state.siteClipShape='circle';
    const circle=fabricate({vertical:2,scale:500,stock:3});
    state.siteClipShape='square';
    return {m,mm,bytes,check,invariant,cuts,solid,area,island,pocket,individual,validMerges,areaError,road,length,terrainArea,invalid:invalid.counts,
      depression:depression[0].length,peaks:peaks.length,report:job.report,round:circle.report};
  },synthetic());
  const dwg=DwgReader.readFromStream(Uint8Array.from(report.bytes).buffer);
  delete report.bytes;
  assert.equal(dwg.header.insUnits,4);
  const footprint=[...dwg.modelSpace.entities].find(v=>v.layer.name==='Buildings');
  assert.ok(footprint.isClosed);
  for(const [k,d] of [['x',10000],['y',20000]]){
    const values=footprint.vertices.map(v=>v.location[k]);
    assert.equal(Math.max(...values)-Math.min(...values),d);
  }
  assert.deepEqual(report.m,[6,0,-20,10,0]);
  assert.deepEqual(report.mm,[4,0,-20000,10000,0]);
  assert.equal(report.check.counts.badBuildingEdges,0);
  assert.equal(report.invariant,true);
  assert.equal(report.terrainArea,96*96);
  assert.equal(report.report.intervalM,1.5);
  assert.equal(report.report.terrainLayers,6);
  assert.deepEqual(report.cuts,[-240,-156.25,-62.5,31.25,125,218.75]);
  assert.equal(report.depression,2);assert.equal(report.peaks,2);
  assert.equal(report.solid,96*96);assert.equal(report.area,16*22-8*5);
  assert.equal(report.island,3);assert.equal(report.pocket,2);
  assert.ok(report.validMerges&&report.areaError<.1&&report.individual,JSON.stringify([report.areaError,report.individual]));
  assert.ok(Math.abs(report.road.reduce((a,b)=>a+b)-464)<.001,JSON.stringify(report.road));
  assert.equal(report.length,10);
  assert.ok(report.invalid.openCuts&&report.invalid.selfIntersections&&report.invalid.invalid&&report.invalid.zeroLength);
  assert.deepEqual(report.report.errors,[]);assert.deepEqual(report.round.errors,[]);
  assert.equal(report.round.intervalM,.75);
  await page.click('[data-tab=io]');
  await page.click('#fab-open');
  await page.selectOption('#fab-preset','urban');
  assert.equal(await page.locator('#fab-count').isVisible(),false);
  assert.equal(await page.locator('#fab-levels').isVisible(),false);
  await page.selectOption('#fab-mode','levels');
  assert.equal(await page.locator('#fab-levels').isVisible(),true);
  await page.selectOption('#fab-preset','terrain');
  await page.fill('#fab-span','480');
  await page.locator('#fab-settings details').filter({hasText:'Water & bank profile'}).locator('summary').click();
  await page.selectOption('#fab-treatment','insert');

  await page.waitForSelector('#fab-result:not([hidden])');
  await page.selectOption('#fab-select','Terrain_01');
  await page.click('[data-step=export]');
  if(await page.isVisible('#fab-accept'))await page.check('#fab-accept');
  await page.locator('#fab-card').screenshot({path:resolve(out,'fabrication.png')});
  const download=async format=>{
    const waiting=page.waitForEvent('download');
    await page.click('[data-fab='+format+']');
    return readFile(await (await waiting).path());
  };
  const zip=unzipSync(await download('zip')),names=Object.keys(zip);
  const profile=names.find(v=>v.endsWith('_Terrain_01.dxf'));
  assert.equal(strFromU8(zip[profile]),(await download('dxf')).toString());
  assert.ok(names.some(v=>v.endsWith('_Assembly_Guide.pdf')&&strFromU8(zip[v]).startsWith('%PDF')));
  assert.match((await download('svg')).toString(),/width="480mm"/);
  const ply=DwgReader.readFromStream(Uint8Array.from(await download('dwg')).buffer);
  assert.equal(ply.header.insUnits,4);
  assert.ok([...ply.modelSpace.entities].filter(p=>p.layer.name==='Cut').every(p=>p.isClosed));
  await page.click('[data-step=plates]');
  await page.click('#fab-edit');
  await page.locator('#fab-edit-area label').filter({hasText:'Material'}).locator('input').fill('Grey card');
  await page.locator('#fab-edit-area button').filter({hasText:'Apply to plate'}).click();
  await page.waitForSelector("#fab-result:not([hidden])");
  assert.match(await page.locator('#fab-caption').innerText(),/Grey card/);
  await page.click('#fab-close');
  await page.evaluate(()=>{const t=JSON.stringify(state);parseAnyJSON(t);});
  assert.equal(await page.evaluate(()=>state.fabrication.overrides.Terrain_01.material),'Grey card');
  const locations={};
  const load=async name=>readFile(new URL('./fixtures/'+name,import.meta.url));
  for(const place of ['leicester','venice','highlands','manhattan','sydney','nairn']){
    const f=place==='nairn'?JSON.parse(gunzipSync(await load('nairn.json.gz'))):JSON.parse(await load(place+'.json'));
    const dem=place==='nairn'?JSON.parse(await load('nairn-dem.json')):null;
    locations[place]=await page.evaluate(({elements,lat,lon,radius,dem})=>{
      const parsed=parseOSMElements(elements,lat,lon,radius,'square');
      replaceSceneLayers(parsed.layers,'Regression',{siteRadiusM:radius,siteClipShape:'square',resetTerrain:true});
      const n=dem?.n||17;
      finalizeTerrainGrid(dem?.heights||Array.from({length:n*n},(_,i)=>Math.abs(i%n-8)),n,dem?.source||'Synthetic valley',dem?'real':'custom');
      const m=masterSite(),check=checkCAD(cadPlan(false,m));
      const job=fabricate({scale:dem?2500:1000,stock:2,base:3,depth:4,treatment:'insert',registration:true,buildings:'parts'},m);
      const r=job.report;
      return {errors:[...check.errors,...r.errors],model:r.modelMm,interval:r.intervalM,paths:r.paths,layers:r.terrainLayers,ms:r.durationMs,notes:m.notes};
    },{elements:f.elements,lat:f.lat,lon:f.lon,radius:dem?680:120,dem});
    assert.deepEqual(locations[place].errors,[],place+' '+JSON.stringify(locations[place]));
  }
  assert.deepEqual(locations.nairn.model,[544,544,13]);
  await writeFile(resolve(out,'fabrication.json'),JSON.stringify({report,locations},null,2));
  return locations;
}
