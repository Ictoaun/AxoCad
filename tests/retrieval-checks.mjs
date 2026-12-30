import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

export async function retrievalChecks(page){
  const fixture=JSON.parse(await readFile(new URL("./fixtures/leicester-terraces-os.json",import.meta.url)));
  const r=await page.evaluate(async f=>{
    const original={readMVT,boundedPayload,readVectorTiles,fetchWithTimeout,loadBritishArea,makeVectorResult,readFusedCover};
    const ctrl=new AbortController(),attempts={},status={},again={},abort={};
    const args=[f.lat,f.lon,f.radius,ctrl.signal];
    const node=id=>document.getElementById(id);
    try{
      vectorTileJSON=null;vectorCache.clear();
      boundedPayload=async url=>{
        if(url.endsWith("planet"))return {tiles:["https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}"]};
        attempts[url]=(attempts[url]||0)+1;
        if(url.endsWith("8139/5363")&&attempts[url]===1)throw Error("HTTP 503");
        if(url.endsWith("8140/5363")&&attempts[url]===1)throw Error("HTTP 429");
        if(url.endsWith("8139/5364")&&attempts[url]===1)return new Uint8Array();
        return Uint8Array.of(1);
      };
      readMVT=()=>[{name:'building',features:[{}]}];
      await readVectorTiles(...args,status);
      await readVectorTiles(...args,again);
      ctrl.abort();const stopped=await readVectorTiles(...args,abort);
      const dateline=vectorTilePlan(12,179.999,500);
      const polar=vectorTilePlan(86,0,500);
      const point=(lat,lon)=>{node("osm-lat").value=lat;node("osm-lon").value=lon;syncMapPicker();return !node("gb-coverage")&&!node("gb-buildings");};
      const automatic=point(-33,151)&&point(f.lat,f.lon);
      node("osm-radius").value=f.radius;node("osm-shape").value="square";
      node("chk-auto-dem").checked=false;
      // Drive the same request, fallback, scene replacement and save paths as Load site.
      readVectorTiles=async()=>null;readFusedCover=async()=>null;
      loadBritishArea=async()=>f;
      fetchWithTimeout=async()=>new Response(JSON.stringify({elements:[
        {type:"way",id:72,tags:{highway:"residential"},geometry:[{lat:f.lat,lon:f.lon},{lat:f.lat,lon:f.lon+.00005}]}
      ],osm3s:{timestamp_osm_base:"fixture"}}));
      await fetchOSMData();
      const saved=JSON.stringify(state),report=geographicalReport();
      const homes=report.categories.find(x=>x.layer==="Buildings");
      const n=report.acquisition?.buildingRecovery?.osOpenMapLocal?.[0]?.accepted;
      const restored=()=>geographicalReport().categories.find(x=>x.layer==="Buildings").total;
      loadBritishArea=async()=>{throw Error("Byte ranges unavailable");};
      await fetchOSMData();
      const kept=restored()===0&&state.layers.find(l=>l.kind==="road").primitives.length===1&&state.siteEvidence.warnings.some(w=>w.includes('unavailable'));
      // The same automatic path outside GB, including a tile-only house
      // and a conflicting footprint across the primary road.
      const lat=-33.86,lon=151.21;
      point(lat,lon);
      let osCalls=0;
      loadBritishArea=async()=>{osCalls++;throw Error("Wrong region");};
      readVectorTiles=async()=>[{z:14}];
      const xy=(x,y)=>({lat:lat+y/111320,lon:lon+x/(111320*Math.cos(lat*Math.PI/180))});
      const house=(id,y)=>({type:"way",id,tags:{building:"house"},geometry:[[0,y],[9,y],[9,y+6],[0,y+6],[0,y]].map(a=>xy(...a))});
      makeVectorResult=()=>{
        const q=parseOSMElements([house(1,12),house(2,-3)],lat,lon,f.radius,"square");
        for(const l of q.layers)for(const p of l.primitives)Object.assign(p,{sourceIds:["osm","tiles"],generalized:true});
        return q;
      };
      fetchWithTimeout=async()=>new Response(JSON.stringify({elements:[
        {type:"way",id:3,tags:{highway:"residential"},geometry:[xy(-10,0),xy(20,0)]}
      ]}));
      await fetchOSMData();
      const world=[osCalls,restored(),state.siteEvidence.buildingRecovery.vector.obstacles,state.siteEvidence.buildingRecovery.automatic];
      osmCache.clear();
      let gets=0;
      readVectorTiles=async()=>null;
      fetchWithTimeout=async(url,opt)=>{
        if(opt.method==="POST")return new Response("",{status:405});
        const q=new URL(url).searchParams.get("data");
        if(q.includes('way["highway"]')&&q.includes("parking")&&q.includes("out tags geom"))gets++;
        return new Response(JSON.stringify({elements:[
          {...house(1,12),tags:{amenity:"parking"}},
          {type:"way",id:4,tags:{highway:"service",service:"driveway"},geometry:[xy(0,0),xy(0,12)]}
        ]}));
      };
      await fetchOSMData();
      const compact=[gets,state.layers.length,state.layers.find(l=>l.kind==="hardscape")?.primitives.length,
        state.layers.find(l=>l.kind==="road")?.primitives[0]?.service];
      parseAnyJSON(saved,"British.json");
      return {n,compact,automatic,world,kept,restored:restored(),os:homes?.sourceIds.includes("osgb"),
        credits:report.credits.some(v=>v.includes("Contains OS data")),partial:status.received,retries:status.retries,
        failures:status.failed.length,after:again.received,requests:Object.values(attempts).reduce((a,b)=>a+b,0),
        aborted:stopped===null,wrapped:dateline.some(t=>t.x===0)&&dateline.some(t=>t.x===2**t.z-1),polar:polar.length};
    }finally{
      ({readMVT,boundedPayload,readVectorTiles,fetchWithTimeout,loadBritishArea,makeVectorResult,readFusedCover}=original);
      vectorTileJSON=null;vectorCache.clear();osmCache.clear();
    }
  },fixture);
  assert.deepEqual(r,{n:13,compact:[1,8,1,"driveway"],automatic:true,world:[0,1,1,true],kept:true,restored:13,os:true,credits:true,
    partial:3,retries:2,failures:1,after:4,requests:7,aborted:true,wrapped:true,polar:0});
  return r;
}
