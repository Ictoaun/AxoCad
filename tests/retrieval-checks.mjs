import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

export async function retrievalChecks(page){
  const fixture=JSON.parse(await readFile(new URL("./fixtures/leicester-terraces-os.json",import.meta.url)));
  const r=await page.evaluate(async f=>{
    const original={readMVT,boundedPayload,readVectorTiles,fetchWithTimeout,loadBritishArea,readFusedCover};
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
      const point=(lat,lon)=>{node("osm-lat").value=lat;node("osm-lon").value=lon;syncMapPicker();return node("gb-coverage").hidden;};
      const hidden=point(-33,151),shown=!point(f.lat,f.lon);
      node("osm-radius").value=f.radius;node("osm-shape").value="square";
      node("gb-buildings").checked=true;node("chk-auto-dem").checked=false;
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
      parseAnyJSON(saved,"British.json");
      return {n,shown,hidden,kept,restored:restored(),os:homes?.sourceIds.includes("osgb"),
        credits:report.credits.some(v=>v.includes("Contains OS data")),partial:status.received,retries:status.retries,
        failures:status.failed.length,after:again.received,requests:Object.values(attempts).reduce((a,b)=>a+b,0),
        aborted:stopped===null,wrapped:dateline.some(t=>t.x===0)&&dateline.some(t=>t.x===2**t.z-1),polar:polar.length};
    }finally{
      ({readMVT,boundedPayload,readVectorTiles,fetchWithTimeout,loadBritishArea,readFusedCover}=original);
      vectorTileJSON=null;vectorCache.clear();osmCache.clear();
    }
  },fixture);
  assert.deepEqual(r,{n:13,shown:true,hidden:true,kept:true,restored:13,os:true,credits:true,
    partial:3,retries:2,failures:1,after:4,requests:7,aborted:true,wrapped:true,polar:0});
  return r;
}
