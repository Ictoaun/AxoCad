import assert from 'node:assert/strict';
import {writeFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

// Same workload on the unmodified v1.2 standalone and each candidate.
// No network, synthetic terrain and geometry. CDP GC is outside timed regions.
export function district(side=32) {
  const elements=[], point=(x,y)=>({lat:y/111320,lon:x/111320});
  function way(tags,xy) {
    elements.push({type:'way',id:elements.length+1,tags,geometry:xy.map(p=>point(...p))});
  }
  const cell=896/side, w=cell*.47;
  for(let i=0;i<side;i++)for(let j=0;j<side;j++){
    const x=-448+i*cell,y=-448+j*cell;
    way({building:'yes',height:String(8+(i+j)%14)},[[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]]);
  }
  for(let i=0;i<side;i+=4){
    const s=-448+(i+.75)*cell;
    way({highway:'residential',width:'7'},[[s,-500],[s,500]]);
    way({highway:'footway',width:'2'},[[-500,s],[500,s]]);
  }
  way({landuse:'meadow'},[[-490,-490],[490,-490],[490,490],[-490,490],[-490,-490]]);
  return elements;
}

async function measure(browser,file,side){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,timezoneId:'UTC'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});
  const cdp=await page.context().newCDPSession(page);
  const heap=async()=>{
    await cdp.send('HeapProfiler.collectGarbage');
    const stats=await cdp.send('Runtime.getHeapUsage');
    return Math.round(stats.usedSize/1024);
  };
  const initialKiB=await heap();
  const values=await page.evaluate(elements=>{
    const now=()=>performance.now(), start=now();
    const parsed=parseOSMElements(elements,0,0,500,'square'),parseMs=now()-start;
    Object.assign(state,{explosion:0,showShadows:false,analysisOverlay:'none',zoom:1.15,pitch:32,yaw:40});
    replaceSceneLayers(parsed.layers,'Benchmark',{siteRadiusM:500,resetTerrain:true,geoLat:0,geoLon:0});
    const loadMs=now()-start;
    const series=(rotate)=>{
      const samples=[];
      for(let i=0;i<11;i++){
        if(rotate)state.yaw+=2;
        const t=now();renderScene();samples.push(now()-t);
      }
      return samples.slice(2).sort((a,b)=>a-b)[4];
    };
    const flatMs=series(true),N=65;
    const heights=Array.from({length:N*N},(_,k)=>100+40*Math.sin((k%N)*.08)*Math.cos(Math.floor(k/N)*.1));
    const t=now();
    finalizeTerrainGrid(heights,N,'Benchmark','custom');
    const gridMs=now()-t;
    Object.assign(state.terrain,{enabled:true,drape:true,showMesh:true,showContours:false,reliefScale:1.5});
    const drapeStart=now();renderScene();
    const firstDrapeMs=now()-drapeStart, orbitMs=series(true), repeatMs=series(false);
    const windStart=now(),wind=getWindShelterGrid(),windMs=now()-windStart;
    return {features:elements.length,buildings:parsed.counts.buildings,parseMs,loadMs,flatMs,gridMs,firstDrapeMs,orbitMs,repeatMs,windMs,
      windSum:wind.reduce((s,x)=>s+x,0),centerM:sampleTerrainM(0,0),size:[canvas.width,canvas.height]};
  },district(side));
  values.heapKiB=(await heap())-initialKiB;
  assert.equal(values.buildings,side*side);
  assert.ok(values.orbitMs<2000&&values.firstDrapeMs<30000&&Number.isFinite(values.windSum));
  assert.deepEqual(errors,[]);
  await page.close();
  return values;
}

const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
try{
  const report={browser:browser.version(),samples:[]};
  const files=process.argv.slice(2);
  if(!files.length)files.push('dist/AxoCAD.html');
  for(let n=0;n<3;n++)for(const file of n%2?[...files].reverse():files){
    const sample={file,...await measure(browser,file,32)};
    report.samples.push(sample);
    console.log('BENCH',JSON.stringify(sample));
  }
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/performance.json',JSON.stringify(report,null,2)+'\n');
} finally {await browser.close();}
