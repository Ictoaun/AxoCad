// Same metrics on any two versioned standalone builds. No live API calls.
import {chromium} from 'playwright';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try{
 const page=await browser.newPage();await page.route(/^https?:/,r=>r.abort());
 await page.goto(pathToFileURL(resolve(process.argv[2]||'dist/AxoCAD.html')).href);
 const results={};
 for(const name of ['leicester','leicester-canal','highlands','venice','manhattan','sydney','nairn']){
   const f=JSON.parse(name==='nairn'?gunzipSync(readFileSync('tests/fixtures/nairn.json.gz')):readFileSync('tests/fixtures/'+name+'.json'));
   results[name]=await page.evaluate(({elements,lat,lon,radius})=>{
     const t=[];let site;
     for(let i=0;i<5;i++){
       const a=performance.now();site=parseOSMElements(elements,lat,lon,radius,'square');t.push(performance.now()-a);
     }
     const all=site.layers.flatMap(l=>l.primitives);
     const rgba=footprintPixels(site.layers,radius,384);
     return {radius,sourceElements:elements.length,medianMs:+t.sort((a,b)=>a-b)[2].toFixed(2),
       counts:Object.fromEntries(site.layers.map(l=>[l.kind,l.primitives.length])),
       nonSimple:all.filter(p=>p.type==='poly'&&!isSimpleRing(p.points)).length,estimated:all.filter(p=>p.estimatedHeight||p.estimatedWidth).length,
       identified:all.filter(p=>p.sourceRef).length,coveredPct:+(rgba.filter((x,i)=>i%4===3&&x>=128).length*100/(384*384)).toFixed(2)};
   },{elements:f.elements,lat:f.lat,lon:f.lon,radius:name==='nairn'?680:name==='leicester-canal'?f.radius:120});
 }
 results.controls=await page.evaluate(()=>{
   const way=(id,tags,x,w)=>({id,type:"way",tags,geometry:[[x,0],[x+w,0],[x+w,10],[x,10],[x,0]].map(([x,y])=>({lon:x/111320,lat:y/111320}))});
   const site=parseOSMElements([way(1,{building:'house'},0,20),way(2,{'building:part':'yes',height:5},0,4)],0,0,48);
   const polys=site.layers.at(-1).primitives;
   const area=r=>Math.abs(signedPolyArea(r));
   return {buildingAreaM2:polys.reduce((s,p)=>s+area(p.points)-(p.holes||[]).reduce((a,h)=>a+area(h),0),0),
     widthM:getOsmRoadWidthM({highway:'residential','width:carriageway':'7.2'}),
     heightM:getBuildingMetrics({building:'yes',height:'10 ft 6 in'},10).totalH,
     trail:!!classifySite({designation:'public_right_of_way',foot:'designated'}).isFootpath,
     garden:!!classifySite({'garden:type':'allotment_garden'}).isGreen,
     water:!!classifySite({water:'mill_pond'}).isWaterA};
 });
 writeFileSync(process.argv[3]||'test-results/geo-benchmark.json',JSON.stringify(results,null,2)+'\n');
 console.log(results.controls,results.nairn);
}finally{await browser.close()}
