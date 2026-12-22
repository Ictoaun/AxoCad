import assert from 'node:assert/strict';
import {synthetic} from './fixtures/synthetic.mjs';
export async function suiteChecks(p){
 const r=await p.evaluate(async f=>{
   const {layers}=parseOSMElements(f.elements,f.lat,f.lon,f.radius,'square');
   replaceSceneLayers(layers,f.name,{siteRadiusM:120,siteClipShape:'square',resetTerrain:true});
   const get=k=>state.layers.find(l=>l.kind===k);
   const box=(x,y,a,b)=>rectProfile(x,y,a,b)[0][0];
   get('water').primitives=[{type:'poly',points:box(-25,10,25,25),holes:[box(-4,14,4,19)]}];
   get('road').primitives=[{type:'line',x1:-48,y1:0,x2:48,y2:0,widthM:10},
     {type:'line',x1:14,y1:7,x2:14,y2:29,widthM:6,bridge:true}];
   state.terrain.heightsM=null;
   const m=masterSite();
   const flat={mode:'flat',stock:1,scale:1000,width:520,length:420,base:3,baseCount:2,depth:4,bed:3,
      treatment:'insert',bank:'both',upper:2,lower:2,upperWidth:1,lowerWidth:1,insertStock:1,bridges:true,
      bridgeStyle:'truss',buildings:'stacked',buildingStock:2,relief:{road:-1,footpath:-1,parking:-1,green:1}};
   const job=fabricate(flat,m);
   const opening=fabricate({...flat,treatment:"open",buildings:"engrave"},m);
   if(opening.report.errors.length||opening.inserts.length||opening.terrain.some(t=>fabInside(t.shape,5,15))||
      !fabInside(opening.stack[0].shape,5,15)||flat.bank!=="both")throw Error("Water toggle changed the base or retained hidden shelves.");
   const h=(x,y)=>job.terrain.reduce((a,s)=>a+(fabInside(s.shape,x,y)?s.thickness:0),0);
   const banks=['above','below','both','none'].map(bank=>{
     const j=fabricate({...flat,bank,buildings:'engrave',tile:'grid',joint:'tabs',frame:'site',kerf:.08},m);
     return [bank,j.tiles.length,j.report.errors,j.report.framedMm,j.report.packing];
   });
   const adjust=fabricate({mode:'flat',base:0,stock:2,scale:1000,kerf:.12,tile:'size',tileWidth:100,tileLength:140,frame:'tiles',width:500,length:500},m);
   const [lo,hi]=drawingBounds(adjust.terrain[0]);
   finalizeTerrainGrid(Array.from({length:81},(_,i)=>i%9),9,'Ramp','custom');
   const cfg={scale:1000,width:510,length:420,count:130,mode:'count',base:0,stock:1,engrave:false,buildings:'omit',waterLine:false};
   const session=fabricationSession();
   const started=session.run(cfg,"ramp",()=>{}).catch(e=>e.message);session.close();
   const cancelled=await started;
   const big=await session.run(cfg,"ramp",()=>{});
   const cached=await session.run({...cfg,count:5},"ramp",()=>{});
   session.close();
   const modes=[{mode:'auto'},{mode:'interval',interval:2},{mode:'levels',levels:'0.16, 1, 3.5, 7.5'},{mode:'custom',plies:'1,2,1'}].map(o=>{
     const j=fabricate({...cfg,...o,datum:0},m);return [j.terrain.map(s=>s.z),j.report.errors];
   });
   const mixed=fabricate({...cfg,mode:'auto',datum:0,overrides:{Terrain_01:{material:'Ply',colour:'#bb9900',thickness:2}}},m);
   const lam=fabricate({...cfg,mode:'flat',stock:2,overrides:{Terrain_01:{split:2}},tile:'grid',jointGap:.2},m);
   const seam=fabricate({...cfg,mode:'flat',tile:'grid',avoidSeams:true,bridges:true},m);
   const test=fabricate({...cfg,mode:'flat',tile:'grid',adjust:{Terrain_01_R01C01:[-500,0]}},m);
   const shape=rectProfile(0,0,100,100);
   shape[0].push(box(15,15,85,85));
   const parts=[shape,rectProfile(0,0,60,60)].map((nominal,i)=>({...job.terrain[0],id:'part'+i,width:110,length:110,nominal,paths:cutProfiles(nominal)}));
   const pack=mode=>packStock(parts,{margin:2,spacing:2,reuse:true},mode).length;
   return {lamination:[lam.terrain.length,lam.terrain[1].bottom,lam.report.assembledHeightMm,lam.report.errors,lam.report.intentionalSeamAreaMm2],shift:seam.report.seamShiftMm,heights:[h(38,35),h(-30,0),h(0,15),h(5,15)],errors:job.report.errors,insert:job.inserts[0].bottom,bridges:job.parts.filter(p=>p.role==='Bridge').length,
     plies:job.schedule[0][5],banks,kerf:hi[0]-lo[0],edge:adjust.tiles.length,adjust:test.report.errors,cancelled,
     count:big.terrain.length,stressMs:big.report.durationMs,bigErrors:big.report.errors,cached:cached.report.cachedSections,
     mixed:mixed.terrain.slice(0,3).map(s=>[s.material,s.z]),modes,packing:[pack('grid'),pack('waste')]};
 },synthetic());
 assert.deepEqual(r.lamination.slice(0,4),[2,1,2,[]]);assert.ok(Math.abs(r.lamination[4]-191.92)<.0001);
 assert.deepEqual(r.errors,[]);assert.equal(r.heights[0],8);assert.equal(r.heights[1],7);
 assert.equal(r.heights[2],8);assert.equal(r.heights[3],1);
 assert.equal(r.insert,9);assert.equal(r.plies,6);assert.equal(r.bridges,3);
 for(const [bank,n,e,frame] of r.banks){assert.ok(n>8,bank);assert.deepEqual(e,[],bank);assert.deepEqual(frame,[256.4,256.4]);}
 assert.ok(Math.abs(r.kerf-240.12)<1e-5);assert.equal(r.edge,6);
 assert.ok(r.adjust.length);assert.match(r.cancelled,/cancelled/);assert.equal(r.count,130);
 assert.deepEqual(r.bigErrors,[]);assert.ok(r.cached>0);assert.deepEqual(r.packing,[2,1]);
 assert.deepEqual(r.mixed,[['Ply',0],['Mountboard',2],['Mountboard',3]]);
 assert.deepEqual(r.modes,[[[0,1,2,3,4,5,6,7],[]],[[0,2,4,6],[]],[[.16,1,3.5,7.5],[]],[[0,1,3],[]]]);
 return r;
}
