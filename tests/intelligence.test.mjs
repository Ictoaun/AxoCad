import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function app(){
 const el=()=>({getContext:()=>({}),style:{}});
 const c={document:{getElementById:el,createElement:el,querySelector:()=>null}};
 const html=readFileSync('dist/AxoCAD.html','utf8');
 runInNewContext(html.slice(html.indexOf('const THEMES ='),html.indexOf('function switchTab('))+'\nthis.state=state;',c);
 return c;
}
const way=(id,tags,x,y,w,h)=>({id,type:'way',tags,geometry:[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([x,y])=>({lon:x/111320,lat:y/111320}))});
test('a building part replaces only its actual footprint',()=>{
 const c=app(),base=way(1,{building:'house'},0,0,20,10),part=way(2,{'building:part':'yes',height:4},0,0,4,10);
 const site=c.parseOSMElements([base,part,part],0,0,48);
 const buildings=site.layers.find(l=>l.kind==='building').primitives;
 assert.equal(site.counts.duplicates,1);
 assert.equal(site.counts.partRepairs,1);
 assert.equal(buildings.length,2);
 assert.ok(Math.abs(buildings.reduce((a,p)=>a+Math.abs(c.signedPolyArea(p.points)),0)-200)<1e-5);
 assert.equal(buildings[1].sourceRef,'way:2');
 assert.ok(buildings[1].buildingPart);
 const raised=c.parseOSMElements([base,way(3,{'building:part':'yes',min_height:3},0,0,4,10)],0,0,48);
 assert.equal(raised.counts.partRepairs,0);
});
test('parking multipolygon member cannot fill its courtyard',()=>{
 const c=app(),outer=way(1,{amenity:'parking'},0,0,20,10);
 const rel={type:'relation',id:2,tags:{type:'multipolygon',amenity:'parking'},members:[
  {...outer,role:'outer',ref:1},{...way(3,{},5,2,4,3),role:'inner',ref:3}]};
 const ps=c.parseOSMElements([outer,rel],0,0,48).layers[4].primitives;
 assert.equal(ps.length,1);assert.equal(ps[0].holes.length,1);
});
test('mixed lengths, carriageways, compass bearings, roof pitch and tag precedence',()=>{
 const c=app();assert.equal(c.parseOsmLengthMeters('-10\''),null);
 assert.ok(Math.abs(c.parseOsmLengthMeters('10 ft 6 in')-3.2004)<1e-9);
 assert.equal(c.getOsmRoadWidthM({highway:'residential','width:carriageway':'7.2m'}),7.2);
 const roof=c.getBuildingMetrics({height:12,'roof:direction':'NE','roof:shape':'gabled','roof:angle':'45'},8);
 assert.equal(roof.roofDir,45);assert.ok(Math.abs(roof.roofH-4)<1e-8);
 assert.ok(c.classifySite({designation:'public_right_of_way',foot:'designated'}).isFootpath);
 assert.ok(c.classifySite({water:'mill_pond'}).isWaterA);
 assert.ok(c.classifySite({'garden:type':'allotment_garden'}).isGreen);
 assert.ok(!c.classifySite({highway:'path',landcover:'hedgerow'}).isGreen);
});
test('subcell mapped channel at 2 km radius stays 0.6 m wide',()=>{
 const c=app(),r=2000;
 const f=c.buildBufferedWaterwayAreas([{points:[[-1,0],[1,0]],widthM:.6}],r);
 const y=f[0].points.map(q=>q[1]);
 assert.ok(Math.abs((Math.max(...y)-Math.min(...y))*r/48-.6)<1e-4);
});
test('explicit roof rise, small structures, lane and trail evidence',()=>{
 const c=app();
 const roof=c.getBuildingMetrics({'building:part':'roof',height:'10','roof:height':'2','roof:shape':'gabled'},4);
 assert.deepEqual([roof.totalH,roof.minH,roof.roofH],[10,8,2]);
 assert.equal(c.getBuildingMetrics({height:'.8'},2).totalH,.8);
 assert.equal(c.getBuildingMetrics({height:'2',min_height:'4'},2).heightBasis,'conflict');
 assert.equal(c.getOsmRoadWidthM({highway:'secondary','lanes:forward':1,'lanes:backward':2,'width:lanes':'3|3.5|3'}),9.5);
 assert.equal(c.getOsmRoadWidthM({highway:'secondary',width:'10',lanes:2,'width:lanes':'3|3'}),10);
 assert.equal(c.classifySite({designation:'permissive_bridleway'}).isFootpath,true);
 assert.equal(c.classifySite({water:'retention_pond'}).isWaterA,true);
 assert.ok(c.classifySite({wetland:'salt_marsh'}).isGreen);
});
