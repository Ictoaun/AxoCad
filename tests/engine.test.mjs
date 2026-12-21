import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function app(){
  const el=()=>({getContext:()=>({})});
  const c={document:{getElementById:el,createElement:el,querySelector:()=>null}};
  const html=readFileSync('dist/AxoCAD.html','utf8');
  const code=html.slice(html.indexOf('const THEMES ='),html.indexOf('function switchTab('));
  runInNewContext(code+'\nthis.state=state;this.stats=renderStats;',c);
  return c;
}
test('site index returns a conservative unique set including oversized and edge features',()=>{
  const c=app();
  const items=Array.from({length:625},(_,i)=>{
    const x=i%25*4-50,y=Math.floor(i/25)*4-50;
    return {minX:x,minY:y,maxX:x+4,maxY:y+4,h:10,baseZ:2};
  });
  items.push({minX:-52,minY:-52,maxX:52,maxY:52,h:50,baseZ:3});
  const index=c.makeSiteIndex(items);
  assert.equal(index.maxTop,53);
  for(let i=0;i<117;i++){
    const x=i-56,y=(i*17)%108-54;
    const found=new Set(index.query(x+7,y+2,x,y));
    assert.ok(found.size<100);
    for(const p of items)if(p.maxX>=x&&p.minX<=x+7&&p.maxY>=y&&p.minY<=y+2)assert.ok(found.has(p));
  }
});
test('indexed ray hits match exhaustive occlusion on flat and steep rays',()=>{
  const c=app();
  const b=Array.from({length:144},(_,i)=>{
    const x=i%12*8-48,y=Math.floor(i/12)*8-48;
    return {pts:[[x,y],[x+4,y],[x+4,y+4],[x,y+4]],holes:[],minX:x,minY:y,maxX:x+4,maxY:y+4,h:2+i%5,baseZ:i%2,minH:0};
  });
  const full=b.slice();b.index=c.makeSiteIndex(b);
  for(let i=0;i<400;i++){
    const args=[i%97-48,(i*41)%95-48,i%3,[Math.cos(i),Math.sin(i),.05+(i%15)/16]];
    assert.equal(c.isPointOccluded(...args,b),c.isPointOccluded(...args,full));
  }
});
test('clipping preserves net area and assigns the correct face, including holes',()=>{
  const c=app(),p={points:[[-17,-17],[17,-17],[17,17],[-17,17]],holes:[[[-5,-5],[-5,5],[5,5],[5,-5]]]};
  for(const n of [9,17,65]){
    const pieces=c.drapePieces(p,n);
    const area=pieces.reduce((a,b)=>a+Math.abs(c.signedPolyArea(b)),0);
    assert.ok(Math.abs(area-1056)<.001);
    for(const poly of pieces){
      const i=poly.faceId>>1,r=Math.floor(i/(n-1)),col=i%(n-1);
      for(const [x,y] of poly){
        const u=(x+50)*(n-1)/100-col,v=(y+50)*(n-1)/100-r;
        assert.ok(Math.min(u,v)>=-1e-6&&Math.max(u,v)<=1.000001);
        assert.ok(poly.faceId%2?v+1e-6>=u:u+1e-6>=v);
      }
    }
  }
});
test('texture plan avoids clipping until vector detail is needed, then reuses pieces',()=>{
  const c=app(),layers=[{kind:'green',primitives:[{type:'poly',points:[[0,0],[0,5],[5,0]]}]}];
  const plan=c.getDrapedGroundBuckets(layers,false);
  assert.equal(plan.size,0);assert.equal(plan.plan.length,1);assert.equal(c.stats.clippedFeatures,0);
  const full=c.getDrapedGroundBuckets(layers,true);
  assert.equal(plan,full);assert.ok(full.size>0);
  assert.equal(c.getDrapedGroundBuckets(layers,true),full);
  assert.equal(c.stats.clippedFeatures,1);
  c.invalidateRoadCache();assert.notEqual(c.getDrapedGroundBuckets(layers,false),full);
});
test('building mesh retains level roof on slopes and invalidates on relief and height changes',()=>{
  const c=app(),p={points:[[-10,-10],[10,-10],[10,10],[-10,10]],h:5};
  const t=c.state.terrain;
  Object.assign(t,{enabled:true,heightsM:[0,10,20,0,10,20,0,10,20],gridSize:3,minM:0,reliefScale:1});
  const mesh=()=>{const d=c.terrainBuildingDatum(p);return c.buildingMesh(p,d.max,d.min-.02,true);};
  const a=mesh();assert.equal(a,mesh());
  const {walls,roofs}=c.projectBuilding(a,(x,y,z)=>({x,y:z,depth:y}),[1,0,0]);
  assert.ok(walls.some(f=>f.foundation));assert.equal(new Set(roofs[0].pts.map(v=>v.y)).size,1);
  t.reliefScale=2;const b=mesh();assert.notEqual(b,a);
  p.h=9;assert.notEqual(mesh(),b);
});
test('adaptive mesh respects ridges, diagonal, exact mode and same-range DEM replacement',()=>{
  const c=app(),t=c.state.terrain;
  const heights=Array.from({length:65*65},(_,i)=>Math.floor(i/65)+i%65);
  Object.assign(t,{enabled:true,heightsM:heights,gridSize:65,minM:0,reliefScale:1});
  const m=c.getTerrainMesh(5,false);
  assert.equal(m.step,8);assert.equal(m.indices.length,384);
  assert.equal(c.getTerrainMesh(5,false),m);
  assert.equal(c.getTerrainMesh(5,true).step,1);
  t.heightsM=heights.slice();t.heightsM[1]+=80;
  const fine=c.getTerrainMesh(5,false);
  assert.equal(fine.step,1);
  assert.deepEqual(Array.from(fine.indices.slice(0,6)),[0,1,66,0,66,65]);
  t.heightsM=heights;c.state.projection='persp';
  assert.equal(c.getTerrainMesh(5,false).step,1);
});
test('standalone worker source executes the same parser and streams ordered batches',()=>{
  const c=app(),messages=[];
  const worker={self:{postMessage:m=>messages.push(m)}};
  runInNewContext(c.siteWorkerCode(),worker);
  const ll=(x,y)=>({lat:y/111320,lon:x/111320});
  const ways=Array.from({length:1120},(_,id)=>({type:'way',id,tags:{highway:'path'},geometry:[ll(-10,0),ll(10,0)]}));
  const args=[ways,0,0,500,'square'];
  worker.self.onmessage({data:{args,tests:{}}});
  assert.equal(messages.at(-1).kind,'done',JSON.stringify(messages.at(-1)));
  assert.equal(messages[0].total,1120);
  assert.equal(messages.length,5);
  assert.deepEqual(JSON.stringify(messages.slice(1,-1).flatMap(m=>m.items)),JSON.stringify(c.parseOSMElements(...args).layers[5].primitives));
});
test('instant shadows reuse terrain intersections across camera changes, invalidating for sun and grid changes',()=>{
  const c=app(),l={primitives:[{type:'poly',points:[[0,0],[6,0],[6,6],[0,6]],h:3}]};
  Object.assign(c.state.terrain,{enabled:true,gridSize:5,minM:0,heightsM:Array(25).fill(1)});
  const a=c.getShadowGeometry(l,[1,1,1],true);
  assert.ok(a.length&&a[0].every(Number.isFinite));
  c.state.yaw=57;
  assert.equal(c.getShadowGeometry(l,[1,1,1],true),a);
  c.state.terrain.heightsM=Array(25).fill(2);
  const b=c.getShadowGeometry(l,[1,1,1],true);
  assert.notEqual(b,a);
  assert.notEqual(c.getShadowGeometry(l,[1,0,1],true),b);
});
test('changing exaggeration keeps the physical datum and avoids re-clipping the same building',()=>{
  const c=app(),p={points:[[-12,-12],[10,-12],[10,10],[-12,10]],h:5};
  Object.assign(c.state.terrain,{enabled:true,gridSize:3,minM:0,reliefScale:1,heightsM:[0,0,0,0,18,0,0,0,0]});
  const real=c.terrainBuildingDatum(p,true).max;
  assert.equal(real,18/c.getMetersPerSlab());
  c.state.terrain.reliefScale=3;
  assert.equal(c.terrainBuildingDatum(p).max,3*real);
  assert.equal(c.terrainBuildingDatum(p,true).max,real);
  assert.equal(c.stats.clippedFeatures,1);
});
