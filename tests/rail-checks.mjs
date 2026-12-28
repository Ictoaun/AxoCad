import {railway} from './fixtures/rail.mjs';
import {DwgReader} from '@node-projects/acad-ts';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
export async function railChecks(page,out){
  const rail=await page.evaluate(async f=>{
    const check=(v,msg)=>{if(!v)throw Error(msg);};
    const load=(shape="square",more={})=>parseOSMElements(f.elements,f.lat,f.lon,120,shape,{...ALL_SITE_FILTERS,...more});
    const layer=(l,k)=>l.layers.find(v=>v.kind===k);
    const s=load(),t=layer(s,"rail").primitives;
    check(t.length===9&&s.layers.length===9,"Track count "+t.length);
    check(s.counts.duplicates===1,"Reversed track");
    check(t[0].widthM===3.5&&!t[0].estimatedWidth&&t[1].widthM===3&&t[1].gauge==="1435"&&t[1].estimatedWidth,"Gauge and width");
    check(!t.some(p=>p.referenceOnly),"Subsurface or inactive rail leaked");
    check(layer(s,"building").primitives.length===2&&layer(s,"plaza").primitives.some(p=>p.surfaceType==="platform"),"Station or platform");
    check(layer(s,"footpath").primitives.length===2&&layer(s,"road").primitives.length===3,"Shared street or converted trail");
    check(layer(load("circle"),"rail").primitives.every(p=>p.points.every(q=>Math.hypot(...q)<48.0001)),"Circular plate");
    const ref=load("square",{inactiveRails:true,buriedRails:true});
    check(layer(ref,"rail").primitives.filter(p=>p.referenceOnly).length===6,"Optional references");
    check(buildOverpassQuery(0,0,120,ALL_SITE_FILTERS).includes('"railway"'),"Missing query");
    const put=x=>replaceSceneLayers(x.layers,f.name,{siteRadiusM:120,siteClipShape:"square",geoLat:0,geoLon:0,resetTerrain:true});
    put(ref);
    check(masterSite().sourceCounts.railTracks===9,"Manufacturing contains references");
    put(s);
    const file=JSON.stringify(state),legacy=JSON.parse(file);
    legacy.layers=legacy.layers.filter(l=>l.kind!=="rail");
    legacy.layers[1].color="#323456";legacy.calloutOffsets={"road|Roads":{x:.2,y:.1}};
    parseAnyJSON(JSON.stringify(legacy),"eight.json");
    check(state.layers.length===9&&!layer(state,"rail").primitives.length&&state.layers[1].color==="#323456"&&state.calloutOffsets["road|Roads"].x===.2,"Project migration");
    parseAnyJSON(file,"nine.json");
    check(layer(state,"rail").primitives.length===9,"Saved railway");
    const master=masterSite(),deck=bridgeProfiles(master.bridgeLayers,master.plate);
    const contains=(rows,k,x,y)=>fabInside(rows.find(l=>l.kind===k).primitives.map(cadFace),x,y);
    check(deck.length===1&&deck[0].layer.kind==="rail"&&deck[0].grade===2,"Rail bridge");
    check(contains(master.layers,"rail",8,22)&&!contains(master.ground,"rail",8,22)&&contains(master.ground,"water",8,22),"Deck cut water");
    check(contains(master.layers,"rail",0,-10)&&contains(master.layers,"road",0,-10)&&!contains(master.layers,"rail",0,-11.2),"Parallel or level crossing");
    for(const {layer:l,region} of surfacePartition(master).groups)if(l.kind==="rail")check(!fabInside(region,8,22),"Railbed in river");
    document.getElementById("sel-export-scale").value="1:1mm";
    const cad=cadPlan(),paths=cad.paths.filter(p=>p.layer==="Rails");
    check(paths.length&&paths.every(p=>p.closed),"Rail CAD paths");
    const data=buildUnified3DExportData();
    check(data.groups.some(g=>g.name==="Rails"&&g.tris.length)&&data.groups.some(g=>g.name==="Rails_Deck"&&g.tris.length),"3D layers "+data.groups.map(g=>g.name));
    const config={...fabDefaults,mode:"flat",base:2,stock:1,scale:1000,reserve:2,bridges:true,actions:{rail:"score"},treatment:"recess",depth:2};
    const laser=fabricate(config);
    check(!laser.report.errors.length&&laser.terrain.at(-1).paths.some(p=>p.layer==="Score")&&laser.stack.slice(0,-1).every(s=>s.paths.every(p=>p.layer==="Cut")),"Score routing "+laser.report.errors);
    Object.assign(state,{explosion:28,showShadows:false,calloutSide:"right"});
    fitDrawing();renderScene();
    check(lastCalloutHitAreas.length===9,"Missing callouts "+lastCalloutHitAreas.length);
    check(planDXF(cadPlan())===planDXF(cad),"Viewport changed CAD");
    Object.assign(window,{railFiles:{'Railway.dxf':planDXF(cad),'Railway.dwg':await encodeDWG(cad),'Railway.json':JSON.stringify(state),'Railway_Laser.zip':fabPackage(laser,"Railway_Laser")}});
    return {tracks:t.length,railPaths:paths.length,referenceLines:6,callouts:lastCalloutHitAreas.length,operations:laser.report.operations};
  },railway());
  const snap=async name=>page.locator('#axo-canvas').screenshot({path:resolve(out,'rail-'+name+'.png')});
  await snap("exploded");
  await page.evaluate(()=>{state.explosion=0;fitDrawing();renderScene();});await snap("assembled");
  const results=await page.evaluate(async()=>{
    finalizeTerrainGrid(Array.from({length:81},(_,i)=>i%9),9,"Analytic ramp","custom");
    state.terrain.enabled=true;state.terrain.drape=true;fitDrawing();renderScene();
    const laser={...fabDefaults,mode:"count",count:4,datum:0,scale:1000,stock:1,base:3,bridges:true};
    const job=fabricate(laser);
    if(job.report.errors.length||job.terrain.filter(s=>s.paths.some(p=>p.feature==="rail")).length<3)throw Error("Stepped rail failure "+job.report.errors);
    const w=printSession(),res=[];
    try{
      for(const [name,opts] of [["Railway_Print",{tracks:"separate"}],["Railway_Solid",{ground:"dem",tracks:"integrated"}],["Railway_Hybrid",{method:"hybrid",tracks:"separate",buildings:"separate"}]]){
        const j=await w.run({...opts,scale:1000,width:300,length:300,trackHeight:1},laser);
        if(j.report.errors.length)throw Error(name+" "+j.report.errors);
        if(!j.parts.some(p=>p.role==="bridge")||opts.tracks==="separate"&&!j.parts.some(p=>p.role==="rail"))throw Error("Missing railway component");
        railFiles[name+".zip"]=await w.file("zip");
        res.push([name,j.parts.length,j.beds.length]);
      }
    }finally{w.close();}
    return res;
  });
  await snap("terrain");
  for(const file of await page.evaluate(()=>Object.keys(railFiles))){
    const [d]=await Promise.all([page.waitForEvent('download'),page.evaluate(name=>downloadBlob(railFiles[name],name),file)]);
    await d.saveAs(resolve(out,file));
  }
  const doc=DwgReader.readFromStream(Uint8Array.from(await (await import('node:fs/promises')).readFile(resolve(out,'Railway.dwg'))).buffer);
  assert.equal(doc.header.insUnits,4);
  assert.equal([...doc.modelSpace.entities].filter(e=>e.layer.name==="Rails"&&e.isClosed).length,rail.railPaths);
  await writeFile(resolve(out,"Railway_evidence.json"),JSON.stringify({...rail,results},null,2));
  return {tracks:rail.tracks,callouts:rail.callouts,railPaths:rail.railPaths,results};
}
