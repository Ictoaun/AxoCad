import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DwgReader} from '@node-projects/acad-ts';

export async function outputChecks(page){
  const click=id=>page.locator('#'+id).click();
  const camera=()=>page.evaluate(()=>[state.pitch,state.yaw,state.zoom,state.panX,state.panY,state.projection,state.cameraMode]);
  await click('hud-top');assert.equal((await camera())[0],90);
  await click('hud-tilt-d');assert.equal((await camera())[0],82);
  await click('hud-tilt-u');assert.equal((await camera())[0],90);
  await click('hud-rot-l');assert.equal((await camera())[1],345);
  await click('hud-rot-r');assert.equal((await camera())[1],0);
  await click('hud-proj-toggle');assert.equal((await camera())[5],'persp');
  await click('hud-mode-pan');assert.equal((await camera())[6],'pan');
  await click('hud-mode-orbit');assert.equal((await camera())[6],'orbit');
  await page.evaluate(()=>{state.projection='mil';state.pitch=30;state.zoom=23;});
  await click('hud-tilt-u');assert.equal((await camera())[5],'iso');
  await click('hud-zoom-in');assert.equal((await camera())[2],24);
  await click('hud-zoom-out');assert.ok((await camera())[2]<24);
  await click('hud-fit');assert.ok((await camera())[2]<5);
  await page.click('[data-tab=layers]');
  await page.click('[data-pane=layers-1]');
  for(const preset of await page.locator('.cam-preset').all()){
    await preset.click();
    const [pitch,yaw]=await camera();
    assert.equal(pitch,Number(await preset.getAttribute('data-pitch')));
    assert.equal(yaw,Number(await preset.getAttribute('data-yaw')));
  }
  await click('btn-reset-view');
  const style=await page.evaluate(()=>{
    const green=state.layers.find(l=>l.kind==='green');
    green.primitives.push({type:'poly',points:[[0,0],[1,0],[0,1]],treeCrown:true,canopy:true,fill:'#ab1234'});
    const svg=()=>{const s=[];renderScene(s);return s.join('');};
    const water=state.layers.find(l=>l.kind==='water');
    const count=water.primitives.length;
    water.primitives.push({type:'poly',points:[[2,0],[3,0],[1,1]],waterType:'satellite-classified water'});
    const initial=svg();
    document.getElementById('chk-satellite-water').click();
    document.getElementById('chk-trees').click();
    const savedSources=state.dataSources,savedSub=state.diagramSub;
    state.dataSources=['osm'];state.diagramSub='TEST CORNER SUBTITLE';
    const sourceLeft=svg();
    document.getElementById('chk-diagram-sub').click();
    const position=document.getElementById('sel-credit-corner');position.value='right';position.dispatchEvent(new Event('change'));
    const info=document.getElementById('sel-info-corner');info.value='right';info.dispatchEvent(new Event('change'));
    const after=svg();
    const preserved=green.primitives.at(-1).treeCrown&&water.primitives.length===count+1&&
      presentationLayers().find(l=>l.kind==='water').primitives.length===count;
    water.primitives.pop();document.getElementById('chk-satellite-water').click();
    green.primitives.pop();document.getElementById('chk-trees').click();
    document.getElementById('chk-diagram-sub').click();
    position.value='left';position.dispatchEvent(new Event('change'));info.value='auto';info.dispatchEvent(new Event('change'));
    state.dataSources=savedSources;state.diagramSub=savedSub;
    return {noMark:!document.getElementById('chk-mark')&&!after.includes('AxoCad v'),subtitle:sourceLeft.includes('>TEST CORNER SUBTITLE</text>')&&!after.includes('>TEST CORNER SUBTITLE</text>'),credit:/text-anchor="end" font-size="10"[^>]*>[^<]*OpenStreetMap/.test(after),tree:initial.includes('#ab1234')&&!after.includes('#ab1234'),preserved};
  });
  assert.deepEqual(style,{noMark:true,subtitle:true,credit:true,tree:true,preserved:true});
  const original=await camera();
  await click('btn-hdr-export3d');
  const dims=await page.evaluate(async()=>{
    const results=[];
    for(const size of Object.keys(paperMM))for(const o of ['portrait','landscape']){
      const spec=sheetSpec(size,o,300);
      if(spec.width*spec.height>40000000||(spec.width>spec.height)!==(o==='landscape'))throw Error('Paper dimensions');
      results.push([size,o,spec.width,spec.height,spec.dpi]);
    }
    for(const layout of ['fit','plan','pair','exploded']){
      const canvas=paintSheet({...sheetSpec('A5','portrait',96),layout});
      const px=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      if(!px.some((v,i)=>i%4===0&&v<170))throw Error('Empty '+layout);
    }
    return results;
  });
  assert.equal(dims.length,12);
  const download=async selector=>{
    const [d]=await Promise.all([page.waitForEvent('download',{timeout:25000}),page.locator(selector).click()]);
    assert.match(d.suggestedFilename(),/v\d+_\d+_\d+/);
    return readFile(await d.path());
  };
  await page.selectOption('#sheet-size','A5');await page.selectOption('#sheet-orientation','portrait');
  await page.selectOption('#sheet-layout','pair');await page.selectOption('#sheet-dpi','96');
  for(const format of ['pdf','png','jpg']){
    await page.selectOption('#sheet-format',format);
    const data=await download('#save-sheet');
    if(format==='pdf'){
      const pdf=data.toString('latin1');assert.match(pdf,/^%PDF-1.4/);assert.match(pdf,/MediaBox \[0 0 419\.52\d+ 595\.27\d+\]/);
      const pos=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(pos,pos+4),'xref');
    }else if(format==='png'){
      assert.equal(data.readUInt32BE(16),559);assert.equal(data.readUInt32BE(20),794);assert.equal(data.readUInt32BE(data.indexOf('pHYs')+4),3780);
    }else{
      assert.equal(data.readUInt16BE(0),65535-39);assert.equal(data.readUInt16BE(14),96);
    }
    assert.deepEqual(await camera(),original);
  }
  await page.click('#fab-open');
  await page.locator('#fab-settings details').filter({hasText:'Buildings & bridges'}).locator('summary').click();
  await page.selectOption('#fab-buildings','cut');

  await page.waitForSelector('#fab-result:not([hidden])');
  await page.selectOption('#fab-select','Terrain_01');
  await page.click('[data-step=export]');
  if(await page.isVisible('#fab-accept'))await page.check('#fab-accept');
  const laser=(await download('[data-fab=dxf]')).toString().replaceAll('\r','');
  assert.deepEqual([...new Set([...laser.matchAll(/AcDbEntity\n8\n([^\n]+)/g)].map(m=>m[1]))].sort(),['Cut','Engrave']);
  const coordinates=[...laser.matchAll(/\n10\n([-+.0-9]+)\n20\n([-+.0-9]+)/g)].map(m=>[+m[1],+m[2]]);
  for(const axis of [0,1]){
    assert.equal(Math.min(...coordinates.map(q=>q[axis])),-120);assert.equal(Math.max(...coordinates.map(q=>q[axis])),120);
  }
  const dwgs={};
  for(const mode of ['laser','2d','3d']){
    if(mode==='2d'){
      await page.click('#fab-close');
      await page.click('[data-pane=io-1]');
    }
    const data=await download(mode==='laser'?'[data-fab=dwg]':'[data-cad="'+mode+'"][data-format=dwg]');
    assert.equal(data.subarray(0,6).toString(),'AC1015');
    const doc=DwgReader.readFromStream(Uint8Array.from(data).buffer);
    const entities=[...doc.modelSpace.entities];
    assert.ok(entities.length>0);
    dwgs[mode]=entities.length;
    if(mode==='laser'){
      assert.deepEqual([...new Set(entities.map(e=>e.layer.name))].sort(),['Cut','Engrave']);
      assert.equal(doc.header.insUnits,4);
      assert.ok(entities.filter(e=>e.layer.name==='Cut').every(e=>e.isClosed));
      assert.equal(entities.length,laser.split('\nLWPOLYLINE\n').length-1);
    }else if(mode==='3d')assert.ok(entities.some(e=>e.objectName==='3DFACE'));
  }
  const solid=await page.evaluate(()=>{
    const layer=state.layers.find(l=>l.kind==='building');
    state.layers=[layer];state.terrain.enabled=false;state.heightScale=1;
    document.getElementById('ex-skirt').checked=false;
    const poly=(points,holes=[],extra={})=>({type:'poly',points,holes,h:5,...extra});
    layer.primitives=[
      poly([[0,0],[12,0],[12,10],[10,12],[0,12]],[[[2,2],[2,4],[4,4],[4,2]]]),
      poly([[20,0],[24,0],[24,4],[20,4]]),poly([[24,0],[28,0],[28,4],[24,4]]),
      poly([[28,4],[32,4],[32,9],[28,9]]),
      poly([[0,-30],[4,-30],[4,-25],[0,-25]]),poly([[4,-30],[9,-30],[9,-25],[4,-25]],[],{h:8}),
      poly([[-20,0],[-12,0],[-12,4],[-20,4]],[],{roofH:2,roofShape:'gabled'})
    ];
    let xml;const save=downloadBlob;
    try{downloadBlob=s=>xml=s;exportColladaDAE();}finally{downloadBlob=save;}
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.querySelector('parsererror'))throw Error('Invalid DAE');
    const geom=doc.getElementById('geo_Buildings'),edges=new Map();
    const nums=n=>n.textContent.trim().split(/\s+/).map(Number);
    const positions=nums(geom.querySelector('float_array'));
    let faces=0,internal=0;
    for(const part of geom.querySelectorAll('polylist')){
      const idx=nums(part.querySelector('p')).filter((v,i)=>!(i%2));let offset=0;
      for(const n of nums(part.querySelector('vcount'))){
        const ring=idx.slice(offset,offset+n);offset+=n;faces++;
        if(ring.every(i=>positions[3*i]===24*getMetersPerSlab()))internal++;
        ring.forEach((a,i)=>{
          const b=ring[(i+1)%n],key=[a,b].sort((x,y)=>x-y).join('/');
          const e=edges.get(key)||[0,0];e[0]++;e[1]+=a>b?1:-1;edges.set(key,e);
        });
      }
    }
    return {faces,internal,bad:[...edges.values()].filter(([n,d])=>n!==2||d!==0).length};
  });
  assert.ok(solid.faces>20&&solid.bad===0&&solid.internal===0,JSON.stringify(solid));
  return {dims,dwgs,solid,style};
}
