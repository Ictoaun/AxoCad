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
  assert.equal(m.step,8);assert.equal(m.indices.length,468);
  assert.equal(c.getTerrainMesh(5,false),m);
  assert.equal(c.getTerrainMesh(5,true).step,1);
  t.heightsM=heights.slice();t.heightsM[65*9+9]+=80;
  const fine=c.getTerrainMesh(5,false);
  assert.equal(fine.step,1);
  // Both grid faces meet on the NW-SE diagonal even after clipping the DEM halo.
  const [a,b]=fine.triangles.filter(f=>f.r===8&&f.c===8);
  assert.equal(a.id[0],b.id[0]);assert.equal(a.id[2],b.id[1]);
  for(const shape of ['square','circle']){
    c.state.siteClipShape=shape;
    const {xy,triangles}=c.getTerrainMesh(5,true);
    const area=triangles.reduce((v,f)=>v+c.signedPolyArea(f.id.map(i=>xy[i])),0);
    assert.ok(Math.abs(area-c.signedPolyArea(c.buildClipPolygon(48,shape)))<1e-7);
    assert.ok(xy.every(([x,y])=>(shape==='circle'?Math.hypot(x,y):Math.max(Math.abs(x),Math.abs(y)))<=48.000001));
  }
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

test('only exact, aligned river tips get a bounded width transition in any orientation',()=>{
  const c=app(),plate=c.buildClipPolygon(48,'square');
  const wet=(p,x,y)=>c.pointInPoly(x,y,p.points)&&!p.holes.some(h=>c.pointInPoly(x,y,h));
  for(const angle of [0,.42,1.5,2.7,4,5.2]){
    const tr=([x,y])=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)];
    const sea={points:[[0,0],[3,30],[-3,30]].map(tr),holes:[]};
    const line={waterway:'river',points:[[0,-20],[0,0]].map(tr),widthM:4};
    const run=(l,land=[])=>c.riverJunctions([l],[sea],plate,48,land,[sea],[]);
    assert.equal(run({...line,points:[[0,-20],[0,-.01]].map(tr)}).length,0);
    assert.equal(run({...line,points:[[-20,0],[0,0]].map(tr)}).length,0);
    const join=run(line);
    assert.equal(join.length,1);
    assert.ok(join[0].estimatedCover&&join[0].estimatedWidth&&wet(join[0],...tr([1,3])));
    assert.ok(!wet(join[0],...tr([3,2])));
    const block={points:[[.6,2],[2,2],[2,5],[.6,5]].map(tr)};
    assert.ok(!run(line,[block]).some(p=>wet(p,...tr([1,3]))));
    sea.holes=[block.points];
    assert.ok(!run(line).some(p=>wet(p,...tr([1,3]))));
  }
});

test('a water relation owns its tagged outer way and preserves the dry island',()=>{
  const c=app(),rect=r=>[[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]].map(([x,y])=>({lon:x/111320,lat:y/111320}));
  const outer={id:4,type:'way',tags:{natural:'water'},geometry:rect(38)};
  const relation={id:8,type:'relation',tags:{type:'multipolygon',natural:'water'},members:[
    {type:'way',role:'outer',ref:4,geometry:outer.geometry},{type:'way',role:'inner',ref:5,geometry:rect(10)}]};
  const water=c.parseOSMElements([outer,relation],0,0,48).layers[0].primitives;
  assert.equal(water.length,1);assert.equal(water[0].holes.length,1);assert.ok(c.pointInPoly(0,0,water[0].holes[0]));
});

test('vector clipping preserves disconnected sub-metre arms and edge notches',()=>{
  const c=app(),plate=c.buildClipPolygon(48,'square');
  const u=[[0,42],[.08,42],[.08,50],[4,50],[4,42],[4.08,42],[4.08,51],[0,51]];
  const arms=c.clipFaces(u,[],plate);
  assert.equal(arms.length,2);
  for(const arm of arms)assert.ok(Math.abs(c.signedPolyArea(arm.points)-.48)<.00001);
  const cuts=c.clipFaces([[-10,35],[10,35],[10,55],[-10,55]],[[[-2,44],[2,44],[2,52],[-2,52]]],plate);
  assert.equal(cuts.length,1);assert.equal(cuts[0].holes.length,0);assert.ok(!c.pointInPoly(0,45,cuts[0].points));
});

test('bounded still-water estimates preserve shorelines, islands, uncertain levels and moving water',()=>{
  const c=app(),n=33;
  const lake={points:c.buildClipPolygon(40,'square'),holes:[c.buildClipPolygon(5,'square')],
    type:'poly',sourceIds:['osm'],sourceRef:'way:12',waterType:'lake'};
  const water=[{kind:'water',primitives:[lake]}];
  const source=Array.from({length:n*n},(_,i)=>10+(i%3)*.1);
  const grid=source.slice(),result=c.stillWaterLevels(grid,n,water);
  assert.equal(result.estimates[0].levelM,10.1);
  assert(result.original.length>100);
  assert.equal(grid[16*n+10],10.1);
  assert.equal(grid[16*n+16],source[16*n+16]);
  assert.equal(grid[16*n+4],source[16*n+4]);
  for(const [k,v] of result.original)grid[k]=v;
  assert.deepEqual(grid,source);
  grid[16*n+10]+=10;
  assert.equal(c.stillWaterLevels(grid,n,water).estimates[0].status,'conflicting');
  for(const type of ['river','stream','sea','canal','estuary','water']){
    lake.waterType=type;
    assert.equal(c.stillWaterLevels(grid,n,water).estimates.length,0);
  }
});
