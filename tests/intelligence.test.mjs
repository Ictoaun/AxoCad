import ClipperLib from 'clipper-lib';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function app(){
 const el=()=>({getContext:()=>({}),style:{}});
 const c={ClipperLib,document:{getElementById:el,createElement:el,querySelector:()=>null}};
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

test('Leicester SK grid alignment, frozen OS gap polygons and idempotent recovery',()=>{
 const c=app(),f=JSON.parse(readFileSync('tests/fixtures/leicester-terraces-os.json','utf8'));
 const g=c.gbFrame(f.lat,f.lon,f.radius);
 assert.equal(g.areas.join(),'SK');
 // Independent pyproj EPSG 4326 -> 27700 Helmert result, not surveyed accuracy.
 assert.ok(Math.hypot(g.x-458131.983,g.y-305293.986)<.01);
 assert.equal(c.gbFrame(-33,151,500),null);
 const q=c.britishCandidates(g,f.records,f.area,f.edition,500,'square'),a=c.parseOSMElements([],f.lat,f.lon,500);
 assert.equal(q.rejected,0);
 assert.equal(c.supplementMissingBuildings(a,q,500),13); // SK 1051151 splits in two at the site edge.
 assert.equal(c.supplementMissingBuildings(a,q,500),0);
 const b=a.layers.find(l=>l.kind==='building').primitives;
 assert.equal(b.filter(p=>p.sourceRef.endsWith("/1051151")).length,2);
 assert.ok(b.every(p=>p.sourceIds[0]==='osgb'&&p.estimatedHeight&&p.points.every(([x,y])=>Math.max(Math.abs(x),Math.abs(y))<=48.00001)));
});
test('no pixel exclusion around shared walls, tiny outhouses, holes or duplicates at any scale',()=>{
 for(const radius of [120,500,2500]){
  const c=app(),items=Array.from({length:9},(_,i)=>way(i,{building:'house'},i*4,0,4,9));
  const first=c.parseOSMElements(items.slice(0,1),0,0,radius);
  const backup=c.parseOSMElements([...items,way(42,{building:'shed'},20,20,2,2),way(43,{building:'yes'},2,0,3,9)],0,0,radius);
  const audit={};
  assert.equal(c.supplementMissingBuildings(first,backup,radius,audit),9);
  assert.equal(audit.overlaps,2);
  assert.equal(c.supplementMissingBuildings(first,backup,radius),0);
 }
});

test('secondary terrace edge may lose a sliver, never split or overwrite the detailed house',()=>{
 const c=app(),f=items=>c.parseOSMElements(items,0,0,500),house=(i,x,w)=>way(i,{building:'house'},x,0,w,10);
 const a=f([house(1,0,5)]),q=f([house(2,4.9,5),house(3,-5,15),house(4,1,3)]);
 const homes=s=>s.layers.find(l=>l.kind==='building').primitives;
 homes(q).forEach(p=>p.generalized=true);
 const audit={},first=JSON.stringify(homes(a)[0]);
 assert.equal(c.supplementMissingBuildings(a,q,500,audit),1);
 assert.equal(JSON.stringify(homes(a)[0]),first);
 assert.equal(audit.trimmed,1);
 assert.ok(Math.abs(audit.trimmedM2-1)<1e-4);
 assert.equal(audit.overlaps,2);
 assert.equal(c.supplementMissingBuildings(a,q,500),0);
 assert.equal(homes(a).length,2);
});

test('mapped material vocabularies cover secondary tags and reject unsupported zoning',()=>{
 const c=app();
 for(const tags of [{landuse:'forest_plantation'},{landcover:'grass_strip'},{landuse:'allotment_garden'}])
   assert.ok(c.classifySite(tags).isGreen);
 for(const tags of [{'area:highway':'parking'},{landuse:'parking_lot'},{parking:'surface_parking'}])
   assert.ok(c.classifySite(tags).isParking);
 assert.ok(!c.classifySite({amenity:'parking',location:'underground'}).isParking);
 const tile=(layer,properties)=>c.vectorFeatureTags(layer,{type:3,properties});
 for(const name of ['residential','retail','commercial','industrial'])assert.equal(tile('landuse',{class:name}),null);
 assert.ok(c.classifySite(tile('landuse',{class:'allotments'})).isGreen);
 assert.ok(c.classifySite(tile('landuse',{class:'other',subclass:'parking'})).isParking);
 assert.ok(c.classifySite(tile('landuse',{class:'forecourt'})).isPlaza);
 assert.equal(tile('landuse',{class:'parking',subclass:'underground'}),null);
});

test('tile fallback keeps separate adjoining houses, courtyard holes and raised volumes',()=>{
  const c=app(),r=(x,w)=>[[x,0],[x+w,0],[x+w,9],[x,9]],b=(id,x,w)=>({type:'poly',id,points:r(x,w)});
  const q={primitives:[b('block',0,10),b('house A',0,5),b('house B',5,5),
    {...b('overhead',0,10),minH:1},{...b('yard',12,10),holes:[[[13,1],[13,4],[16,4],[16,1]]]}]};
  assert.equal(c.reconcileTileBuildings(q,48).covered,1);
  assert.equal(q.primitives.map(p=>p.id).join('|'),'house A|house B|overhead|yard');
  assert.equal(q.primitives.at(-1).holes.length,1);
});

test('Leicester west transport and paving survive acquisition, excluding unsupported brownfield fill',()=>{
 const c=app(),s=JSON.parse(readFileSync('tests/fixtures/leicester-west.json'));
 const parsed=c.parseOSMElements(s.elements,s.lat,s.lon,s.radius,s.shape);
 const rows=c.sitePresentationLayers(parsed.layers),refs=k=>rows.find(l=>l.kind===k).primitives.map(p=>p.sourceRef);
 for(const id of [946759416,946759418,946759419,946759420,489117817,697694365,697694366])
   assert.ok(refs('road').includes('way:'+id),String(id));
 for(const id of [1282186701,1282186702])assert.ok(refs('footpath').includes('way:'+id));
 for(const id of [170446946,660989386])assert.ok(refs('hardscape').includes('way:'+id));
 for(const id of [155059768,155059769])assert.ok(!refs('hardscape').includes('way:'+id));
 assert.equal(rows.length,8);
});

test('explicit surface evidence broadens paving and vegetation without zoning or building guesses',()=>{
 const c=app(),tile=(cls,sub)=>c.vectorFeatureTags('transportation',{type:2,properties:{class:cls,subclass:sub}});
 for(const surface of ['bitumen','concrete_tiles','paving_stones:concrete'])
   assert(c.classifySite({landuse:'industrial',surface}).isPlaza);
 assert(!c.classifySite({landuse:'industrial'}).isPlaza);
 assert(!c.classifySite({area:'yes',location:'underground',surface:'concrete'}).isPlaza);
 assert(c.classifySite({landcover:'mixed_woodland'}).isGreen);
 assert.equal(tile('minor','living_street').highway,'living_street');
 assert.equal(tile('driveway').highway,'service');
 assert.equal(tile('path','walkway').highway,'walkway');
 assert.equal(tile('proposed','service'),null);
 const b=c.getBuildingMetrics({'building:height':'12','building:roof:shape':'gable','roof:height':'3'},8);
 assert.equal(b.totalH,12);assert.equal(b.roofShape,'gabled');assert.equal(b.estimatedHeight,false);
});

test('Repton Street • hold brownfield, remove duplicate bay and keep mapped support beneath buildings',()=>{
 const c=app(),f=JSON.parse(readFileSync('tests/fixtures/leicester-repton.json','utf8'));
 const {layers,counts:{hardscapeAudit:a}}=c.parseOSMElements(f.elements,f.lat,f.lon,f.radius);
 const p=layers[4].primitives;
 assert.equal(p.length,4);
 const brown=a.examples.find(q=>q.sourceRef==='way:155059768');
 assert.equal(brown.landuse,'brownfield');assert.ok(Math.abs(brown.parcelM2-41513)<5);
 assert.equal(a.overlapped,1);assert.equal(a.absorbed[0].ref,'way:389740168');
 assert.equal(a.unresolved,0);
 assert.ok(!p.find(q=>q.sourceRef==='way:660989386').groundTrim);
 for(const q of p)assert.ok(!['way:155059768','way:155059769'].includes(q.sourceRef));
});

test('hardscape • retrieval and secondary vocabulary agree without guessing from zoning or line surfaces',()=>{
 const c=app(),f={parking:true,plazas:true};
 for(const q of [c.buildOverpassQuery(1,2,500,f),c.buildOverpassQuery(1,2,500,f,true),c.compactSiteQuery(1,2,500)])
   for(const token of ['surface:material','industrial','parking','man_made'])assert.ok(q.includes(token),token);
 for(const t of [{landuse:'service_yard'},{industrial:'hardstanding'},{man_made:'paved_yard'},
   {landuse:'industrial',surface:'concrete;asphalt'},{barrier:'fence',landuse:'commercial',surface:'paved'}])
   assert.equal(c.classifySite(t).isPlaza,true);
 for(const tags of [{amenity:'bicycle_parking'},{'area:highway':'parking_bay'},{highway:'service',area:'yes',parking:'surface'}])
   assert.equal(c.classifySite(tags).isParking,true);
 for(const t of [{landuse:'industrial'},{landuse:'brownfield'},{landuse:'commercial'},
   {surface:'asphalt;grass'},{highway:'service',service:'parking_aisle',parking:'surface'},
   {location:'underground',amenity:'parking'},{highway:'footway',surface:'concrete'}]){
   const v=c.classifySite(t);assert.ok(!v.isParking&&!v.isPlaza);
 }
});
test('courtyards, planted islands, water and raised upper floors have distinct ground ownership',()=>{
 const c=app();
 const list=[way(1,{landuse:'paved_yard'},-20,-20,40,40),way(2,{building:'house'},-10,-10,5,8),
  way(3,{landuse:'grass'},2,3,4,4),way(4,{natural:'water'},10,-10,5,5),
  way(5,{building:'yes',min_height:'4',height:'8'},-9,7,3,3),
  way(6,{leisure:'park'},-22,-22,44,44),way(7,{highway:'service',service:'parking_aisle'},-8,1,1,1)];
 const s=c.parseOSMElements(list,0,0,48),yard=s.layers[3].primitives[0];
 const area=p=>Math.abs(c.signedPolyArea(p.points))-(p.holes||[]).reduce((a,r)=>a+Math.abs(c.signedPolyArea(r)),0);
 assert.equal(yard.holes.length,2);assert.ok(Math.abs(area(yard)-1559)<.001);
 const calc=c.hardscapeAreas([{kind:"hardscape",primitives:[yard]},s.layers[8]],1);
 assert.ok(Math.abs(calc.exposedM2-1519)<.001);
 assert.ok(Math.abs(calc.underBuildingsM2-40)<.001);
 assert.equal(s.counts.roads,1);
 assert.equal(s.counts.hardscapeAudit.parkTrims,1);
 assert.equal(s.counts.hardscapeAudit.unresolved,0);
});
test('paved pedestrian decks retain their mapped level over water',()=>{
 const c=app();
 const site=c.parseOSMElements([
  way(1,{water:'river',natural:'water'},-5,-30,10,60),
  way(2,{man_made:'bridge',layer:'1',area:'yes',highway:'pedestrian',surface:'paving_stones',min_height:'4'},-10,-2,20,4),
  way(3,{man_made:'bridge',surface:'concrete'},-10,4,20,4)
 ],0,0,48);
 const path=site.layers.find(l=>l.kind==='footpath');
 assert.equal(site.counts.plazas,0);assert.equal(site.counts.hardscapeAudit.untypedDecks,1);
 assert.equal(site.counts.water,1);assert.equal(site.counts.footpathAreas,1);
 assert.ok(path.primitives[0].bridge);assert.equal(path.primitives[0].grade,1);
 c.state.siteRadiusM=48;
 const decks=c.deckSurfaces([path],c.buildClipPolygon(48,'square'),()=>0,false);
 assert.equal(decks.length,1);assert.equal(decks[0].members.length,1);assert.equal(decks[0].z,4);
});

test('only a bounded area with both parking and interior aisle evidence qualifies',()=>{
 const c=app(),node={type:'node',id:8,tags:{amenity:'parking',access:'private'},lat:0,lon:0};
 const aisle=way(2,{highway:'service',service:'parking_aisle'},-4,-3,8,1);
 aisle.geometry.length=2;
 const area=way(1,{area:'yes',access:'private'},-8,-5,16,10);
 const parse=(...es)=>c.parseOSMElements(es,0,0,48).counts.hardscapeAudit;
 assert.equal(parse(node,aisle).unmatchedPoints,1);
 assert.equal(parse(area,node).inferredFromPoints,0);
 assert.equal(parse(area,node,aisle).inferredFromPoints,1);
 assert.equal(parse(area,node,aisle,way(3,{area:'yes'},-20,-15,40,30)).inferredFromPoints,0);
 assert.equal(parse({...area,tags:{area:'yes',landuse:'brownfield'}},node,aisle).inferredFromPoints,0);
 assert.equal(parse(area,{...node,tags:{amenity:'parking',parking:'underground'}},aisle).inferredFromPoints,0);
});

test('independent paving rejects historical, invalid, elevated and repeated observations and respects openings',()=>{
 const c=app();
 assert.equal(c.pavingRequests(52.641709,-1.145496,500).length,0);
 assert.equal(c.pavingRequests(52.009,4.346,300).length,3);
 assert.equal(c.pavingRequests(40.7495,-73.927,390)[0].id,'nyc');
 const ring=(...a)=>way(1,{},...a).geometry.map(p=>[p.lon,p.lat]);
 const outer=ring(-10,-10,20,20),hole=ring(0,0,2,2);
 const row=(extra={},coordinates=[outer,hole])=>({geometry:{type:'Polygon',coordinates},properties:{
   status:'bestaand',relatieve_hoogteligging:0,lokaal_id:'1',functie:'parkeervlak',fysiek_voorkomen:'open verharding',...extra}});
 const r=c.recoverPaving({lat:0,lon:0,radius:48,shape:'square',blockers:[
 {type:'poly',points:[[-12,-10],[-8,-10],[-8,10],[-12,10]]}],
 bundles:[{stats:{id:'bgt',collection:'parking'},features:[row(),row(),row({eind_registratie:'2021'}),
  row({relatieve_hoogteligging:1}),row({lokaal_id:'2'},[outer.slice(1)])]}]});
 const a=r.counts.reports[0];
 assert.deepEqual([a.addedM2,a.accepted,a.duplicate,a.inactive,a.invalid,a.unsupported],[356,1,1,1,1,1]);
 const p=r.layers[0].primitives[0];
 assert.ok(p.estimatedBoundary);assert.equal(p.holes.length,1);assert.equal(p.sourceBoundary.length,2);
});

test('failed, partial and malformed supplemental responses stay distinguishable',async()=>{
 const c=app();c.performance={now:()=>0};
 let i=0;c.boundedPayload=async()=>{if(++i===1)throw Error('HTTP 503');
 return i===2?{type:'FeatureCollection',features:[],links:[{rel:'next'}]}:{}};
 const requests=await c.readPaving(52.009,4.346,300);
 assert.match(requests[0].stats.error,/503/);assert.equal(requests[1].stats.partial,true);
 assert.match(requests[2].stats.error,/Invalid/);
});

test('Berlin mapped tower stack, shared datum and watertight sphere survive the site parser',()=>{
 const c=app(),raw=JSON.parse(readFileSync('tests/fixtures/berlin-tower.json'));
 const parse=elements=>c.parseOSMElements(elements,52.524370,13.410530,500,'square');
 const site=parse(raw.elements),parts=site.layers.find(l=>l.kind==='building').primitives;
 assert.equal(site.counts.nonSolidEnvelopes,1);assert.equal(site.counts.heightDisputes,1);
 assert.equal(parts.length,8);assert.ok(parts.every(p=>p.structuralParent==='way:556435241'));
 const p=parts.find(p=>p.buildingShape==='sphere');
 assert.ok(p); const mesh=c.buildExtrudedFaces(p,0,1,true),edges=new Map();
 const k=q=>q.join();
 const zs=[];
 for(const {pts3} of mesh.walls)for(let i=0;i<pts3.length;i++){
   const a=k(pts3[i]),b=k(pts3[(i+1)%pts3.length]);zs.push(pts3[i][2]/.096);
   assert.notEqual(a,b);assert.ok(!edges.has(a+'/'+b));edges.set(a+'/'+b,b+'/'+a);
 }
 assert.ok([...edges.values()].every(rev=>edges.has(rev)));
 assert.ok(Math.abs(Math.min(...zs)-205)<1e-8&&Math.abs(Math.max(...zs)-235)<1e-8);
 assert.equal(parse(raw.elements.filter(e=>e.id!==326772329)).counts.nonSolidEnvelopes,0);
});
test('vault and dome roof surfaces respect mapped vertical bounds and keep courtyards open',()=>{
 const c=app();
 for(const roofShape of ['round','dome','hipped','skillion','gabled','pyramidal']){
  const p={points:[[0,0],[16,0],[16,8],[0,8]],minH:2,h:8,roofH:5,roofShape};
  const {roofs}=c.buildExtrudedFaces(p,0,1,true);
  const z=roofs.flatMap(r=>r.pts3.map(q=>q[2]));
  assert.equal(Math.min(...z),3);assert.equal(Math.max(...z),8);
  assert.ok(Math.abs(roofs.reduce((s,r)=>s+Math.abs(c.signedPolyArea(r.pts3)),0)-128)<1e-8);
 }
});

test('generalised infill cannot plug a surveyed courtyard, distinct small outbuildings still survive',()=>{
 const c=app(),square=h=>[[-h,-h],[h,-h],[h,h],[-h,h]];
 const site=primitives=>({layers:[{kind:'building',primitives}]});
 const first=site([{type:"poly",points:square(10),holes:[square(5)]}]),audit={};
 const second=site([4.99,1].map(h=>({type:"poly",points:square(h),generalized:true})));
 assert.equal(c.supplementMissingBuildings(first,second,100,audit),1);
 assert.equal(audit.courtyards,1);
 assert.deepEqual(first.layers[0].primitives[1].points,square(1));
});

test("mesh-only collinear reduction keeps real corners and the source ring intact",()=>{
 const c=app(),p=[[0,0],[1,1+1e-15],[2,2],[3,3.00001],[3,4],[0,4]];
 const clean=c.solidRing(p);
 assert.equal(clean.length,5);assert.ok(!clean.includes(p[1])&&clean.includes(p[2]));
 assert.equal(p.length,6);
 assert.equal(c.isSimpleRing([[0,0],[3,3],[0,3],[3,0]]),false);
});
