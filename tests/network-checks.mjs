import assert from 'node:assert/strict';

export async function networkChecks(page){
 const r=await page.evaluate(async()=>{
   const line=(points,widthM,props={})=>({type:"polyline",points,widthM,...props});
   const layer=(kind,primitives)=>({kind,name:kind,primitives,visible:true,opacity:1});
   state.siteRadiusM=48;state.siteClipShape="square";
   const road=layer("road",[line([[-48,0],[0,0]],12),line([[0,0],[48,0]],4)]);
   const foot=layer("footpath",[line([[10,-48],[10,48]],1)]);
   const rail=layer("rail",[line([[-25,-10],[25,-10]],3,{bridge:true,grade:1,deckMinM:3}),
       line([[-25,-30],[-25,10]],2,{bridge:true,grade:2})]);
   const m=cadTransport([road,foot],cadSitePlate());
   const area=r=>r.reduce((acc,a)=>acc+Math.abs(signedPolyArea(a[0])),0);
   const decks=deckSurfaces([rail],cadSitePlate(),()=>1,false);
   const short=cadTransport([layer("road",[line([[-10,0],[10,0]],8,{bridge:true})])],cadSitePlate());
   const abut=cadTransport([layer('road',[line([[-48,0],[-10,0]],8),line([[-10,0],[10,0]],8,{bridge:true}),line([[10,0],[48,0]],8)])],cadSitePlate(),1,true);
   const slope=cadTransport([layer('road',[line([[-30,0],[0,0],[30,0]],5),line([[0,0],[30,1.2]],5)])],cadSitePlate());
   const circ=cadTransport([road,foot],buildClipPolygon(48,'circle'));
   const el=(id,tags)=>({type:'way',id,tags,geometry:[{lon:0,lat:0},{lon:.0001,lat:0}]});
   const tags=[el(1,{highway:"footway",tunnel:"yes"}),el(2,{highway:"residential",tunnel:"yes"}),
    el(3,{highway:"path",location:"underground"}),el(4,{highway:"primary",bridge:"yes",ele:"84",min_height:"4",layer:"1"})];
   const lower=parseOSMElements([el(5,{highway:"cycleway",layer:"-1"}),el(6,{railway:"rail",layer:"-1",cutting:"yes"})],
     0,0,48,"square",ALL_SITE_FILTERS);
   const a=[tags,0,0,48,"square",ALL_SITE_FILTERS];
   const result=await processSiteInWorker(a,new AbortController().signal);
   const routes=result.layers.find(l=>l.kind==="road").primitives;
   return {openCutting:lower.counts.rails===1&&lower.counts.footpaths===1,hidden:result.counts.hiddenTransport,groundArea:area(abut.road),roadArea:area(m.road),pathArea:area(m.footpath),atGrade:fabInside(m.footpath,10,0),
     endCap:fabInside(m.road,2,5),deckArea:area(short.road),heights:decks.map(p=>p.z),
     acute:slope.road.length===1&&slope.road[0].every(isSimpleRing)&&slope.road[0][0].every(([x,y])=>Math.abs(x)<33&&Math.abs(y)<4),
     circular:[...circ.road,...circ.footpath].every(poly=>poly[0].every(p=>Math.hypot(...p)<48.0001)),
     paths:result.counts.footpaths,roads:routes.length,tag:routes[0]?.deckElevationM,
     parity:JSON.stringify(result)===JSON.stringify(parseOSMElements(...a))};
 });
 assert.deepEqual(r,{openCutting:true,hidden:3,groundArea:608,roadArea:768,pathArea:96,atGrade:true,endCap:false,deckArea:160,heights:[4,4.02],acute:true,circular:true,paths:0,roads:1,tag:84,parity:true});
 return r;
}
