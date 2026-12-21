import assert from 'node:assert/strict';
import {writeFile, mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {unlink} from 'node:fs/promises';

// Same workload on the unmodified v1.3.0 standalone and each candidate.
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
    return {js:stats.usedSize,backing:stats.backingStorageSize??null};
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
  const retained=await heap();
  values.heapKiB=Math.round((retained.js-initialKiB.js)/1024);
  values.backingKiB=retained.backing===null?null:Math.round((retained.backing-initialKiB.backing)/1024);
  // Isolate the default shadow workload from the memory reading above.
  values.shadowMs=await page.evaluate(()=>{
    Object.assign(state,{showShadows:true,sunReal:false,sunManualAz:215,sunManualAlt:38});
    renderScene();
    const times=[];
    for(let i=0;i<5;i++){
      state.yaw++;
      const t=performance.now();renderScene();times.push(performance.now()-t);
    }
    return times.sort((a,b)=>a-b)[2];
  });
  assert.equal(values.buildings,side*side);
  assert.ok(values.orbitMs<2000&&values.firstDrapeMs<30000&&Number.isFinite(values.windSum));
  assert.deepEqual(errors,[]);
  await page.close();
  return values;
}

async function largeSite(browser){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(resolve('dist/AxoCAD.html')).href);
  const result=await page.evaluate(async elements=>{
    const t=performance.now(),batches=[];
    const site=await prepareSiteGeometry([elements,0,0,500,'square'],new AbortController().signal,n=>batches.push(n));
    const workerMs=performance.now()-t;
    Object.assign(state,{showShadows:false,explosion:0,zoom:1});
    replaceSceneLayers(site.layers,'Large test',{siteRadiusM:500,resetTerrain:true});
    const loadMs=performance.now()-t,N=65;
    finalizeTerrainGrid(Array.from({length:N*N},(_,i)=>40+Math.sin(i%N*.3)*22),N,'Stress','custom');
    Object.assign(state.terrain,{enabled:true,drape:true,showContours:false,showMesh:true});
    renderScene();const first=performance.now();
    const built=renderStats.buildingsBuilt;
    for(let i=0;i<3;i++){state.yaw+=3;renderScene();}
    const orbitMs=(performance.now()-first)/3,rebuilt=renderStats.buildingsBuilt-built;
    state.explosion=25;
    fitDrawing();const svg=[];renderScene(svg);
    return {buildings:site.counts.buildings,features:elements.length,batches:batches.length,
      workerMs,loadMs,orbitMs,rebuilt,svg:svg.length>4096&&!/NaN|Infinity/.test(svg.join(''))};
  },district(64));
  await page.close();
  console.log('STRESS',JSON.stringify(result));
  assert.ok(result.buildings===4096&&result.batches>=11&&result.svg&&result.rebuilt===0);
  assert.ok(result.loadMs<15000&&result.orbitMs<2500);
  return result;
}

// The PR checkout is shallow. Fetch the pinned v1.3.0 commit only on the
// project's own PR runner. Local benchmarks accept one or more HTML paths.
const files=process.argv.slice(2);
const paired=!files.length&&process.env.GITHUB_REPOSITORY==='Ictoaun/AxoCad'&&process.env.GITHUB_EVENT_NAME==='pull_request';
const prior='test-results/reference-v1.3.0.html';
await mkdir('test-results',{recursive:true});
if(paired){
  const sha='dbe5accca8822b12fde6daf70f325fc28f3c5d58';
  execFileSync('git',['fetch','--quiet','--no-tags','--depth=1','origin',sha]);
  const html=execFileSync('git',['show',sha+':dist/AxoCAD.html']);
  assert.equal(createHash('sha256').update(html).digest('hex'),'713f03603cecbcb2442a5b34312d809a8ec5e2bdcec6ec49af0b4c0bef30b9de');
  await writeFile(prior,html);files.push(prior,'dist/AxoCAD.html');
}
if(!files.length)files.push('dist/AxoCAD.html');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
try{
  const report={browser:browser.version(),samples:[]};
  for(let n=0;n<3;n++)for(const file of n%2?[...files].reverse():files){
    const sample={file,...await measure(browser,file,32)};
    report.samples.push(sample);
    console.log('BENCH',JSON.stringify(sample));
  }
  if(paired){
    const median=(file,k)=>report.samples.filter(s=>s.file===file).map(s=>s[k]).sort((a,b)=>a-b)[1];
    for(const sample of report.samples){
      assert.equal(sample.centerM,report.samples[0].centerM);
      assert.equal(sample.windSum,report.samples[0].windSum);
    }
    for(const k of ['orbitMs','repeatMs','flatMs','loadMs','firstDrapeMs']){
      assert.ok(median(files[1],k)<median(prior,k)*1.5+5,'paired regression in '+k);
    }
  }
  report.stress=await largeSite(browser);
  await writeFile('test-results/performance.json',JSON.stringify(report,null,2)+'\n');
} finally {
  if(paired)await unlink(prior);
  await browser.close();
}
