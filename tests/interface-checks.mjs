import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';

export async function interfaceChecks(page,out){
  const click=selector=>page.locator(selector).first().click();
  const ready=()=>page.waitForSelector('#fab-result:not([hidden])');
  const visible=selector=>page.locator(selector).first().isVisible();
  const count=selector=>page.locator(selector).count();
  const stage=name=>click('[data-step='+name+']');
  const preset=name=>page.selectOption('#fab-preset',name);
  const text=selector=>page.locator(selector).innerText();
  const extent=()=>page.evaluate(()=>[...document.querySelectorAll('#fab-card,.studio-head,.studio-body,.studio-tools,#fab-controls,.studio-foot,#fab-metrics,.studio-pick')]
    .filter(e=>e.clientWidth>0&&e.scrollWidth-e.clientWidth>2).map(e=>[e.id||e.className,e.clientWidth,e.scrollWidth]));
  assert.equal(await count('#layer-list .layer-head'),8);
  assert.equal(await count('.layer-options:visible'),0);
  await click('.layer-toggle');
  assert.equal(await count('.layer-options:visible'),1);
  await click('.layer-toggle');
  for(const [tab,prefix,n] of [['layers','layers',4],['topo','topo',4],['io','io',3]]){
    await click('[data-tab='+tab+']');
    for(let i=0;i<n;i++){
      await click('[data-pane='+prefix+'-'+i+']');
      assert.ok(await visible('#'+prefix+'-'+i));
      assert.equal(await count('#tab-'+tab+' > .pane:visible'),1);
    }
  }
  await click('[data-pane=io-1]');await click('[data-pane=format-1]');
  assert.ok(await visible('#btn-exp-dae'));
  await click('#btn-studio');await ready();
  const initial=await page.evaluate(()=>[state.yaw,state.pitch,state.zoom]);
  await page.keyboard.press('ArrowLeft');await page.keyboard.press('r');
  assert.deepEqual(await page.evaluate(()=>[state.yaw,state.pitch,state.zoom]),initial);
  for(const presetName of ["minimal","river","urban"]){
    await preset(presetName);await ready();
    assert.equal(await page.inputValue("#fab-width"),"1000");
    assert.equal(await page.inputValue("#fab-length"),"700");
  }
  await page.fill('#fab-span','120');await ready();
  assert.equal(await page.inputValue('#fab-scale'),'2000');
  await click('[data-view=section]');assert.ok(await visible('#fab-section'));
  await click('[data-view=explode]');assert.ok(!await visible('#fab-section'));
  await click('#fab-in');assert.equal(await text('#fab-fit'),'140%');
  await click('#fab-fit');assert.equal(await text('#fab-fit'),'Fit');
  await stage('plates');
  const field=(id,k)=>page.locator('.plate-grid [aria-label="'+id+' '+k+'"]');
  await field('Base_Plate','material').fill('Grey board');
  assert.ok(await page.isDisabled('[data-step=export]'));
  await page.keyboard.press('Escape');assert.ok(await visible('#fab-card'));
  await click('#fab-table .ghost');
  assert.equal(await field('Base_Plate','material').inputValue(),'MDF');
  await field('Base_Plate','material').fill('Grey board');
  await field('Base_Plate','thickness').fill('0');
  await click('#fab-build');assert.match(await text('#fab-status'),/positive/);
  await field('Base_Plate','thickness').fill('2');
  await field('Terrain_01','material').fill('Card');
  await click('#fab-build');await ready();
  // The eight-layer sample now includes real deck parts above the stack.
  assert.match(await text('#fab-metrics'),/120 × 120 × 5/);
  await stage('model');
  await page.evaluate(()=>document.querySelector('#fab-bridges').closest('details').open=true);
  await page.uncheck('#fab-bridges');await ready();
  assert.match(await text('#fab-metrics'),/120 × 120 × 4/);
  await page.check('#fab-bridges');await ready();
  assert.match(await text('#fab-metrics'),/120 × 120 × 5/);
  await stage('plates');
  assert.equal(await field('Terrain_01','material').inputValue(),'Card');
  await page.locator('#fab-card').screenshot({path:resolve(out,'studio-layers.png')});
  await page.fill("#fab-plate-filter","Card");
  assert.equal(await count(".plate-grid button"),1);
  await page.fill("#fab-plate-filter","");
  await click("#fab-next-item");
  assert.equal(await page.inputValue("#fab-select"),"Terrain_01");
  await click("#fab-prev-item");
  assert.equal(await page.inputValue("#fab-select"),"Base_Plate");
  await stage('sheets');
  await click("#fab-edit");
  await page.fill("#fab-edit-area input[type=text]","Grey ply");
  await page.fill("#fab-edit-area input[type=number] >> nth=0","910");
  await click("#fab-edit-area button:has-text('Apply stock')");await ready();
  assert.match(await text("#fab-caption"),/Grey ply.*910 × 700/);
  await page.fill("#fab-sheet-filter","Grey ply");
  assert.equal(await count(".sheet-buttons button"),1);
  await page.fill("#fab-sheet-filter","");
  await click("#fab-edit");await click("#fab-edit-area button:has-text('Use layer stock')");await ready();
  assert.match(await text("#fab-caption"),/Grey board.*1000 × 700/);
  await click('#fab-stock-settings details:first-of-type summary');
  await page.selectOption('#fab-tile','grid');await ready();
  assert.ok(await visible('#fab-rows'));
  assert.match(await text('#fab-stock-list'),/12 tile profiles/);
  await page.selectOption('#fab-tile','off');await ready();
  assert.ok(!await visible('#fab-rows'));
  await stage('export');
  if(await visible('#fab-review')){
    assert.ok(await page.isDisabled('[data-fab=zip]'));await page.check('#fab-accept');
  }
  await page.check('#fab-includeDWG');
  const [download]=await Promise.all([page.waitForEvent('download'),click('[data-fab=zip]')]);
  const zip=unzipSync(await readFile(await download.path()));
  assert.ok(Object.keys(zip).some(p=>p.endsWith('.dwg')));
  const cfg=JSON.parse(strFromU8(zip['Fabrication.json']));
  assert.equal(cfg.includeDWG,true);
  assert.equal(cfg.overrides.Base_Plate.material,'Grey board');
  await click('#fab-close');await click('#btn-ui-theme');
  await click('#fab-open');await ready();
  await stage('plates');assert.equal(await field('Base_Plate','material').inputValue(),'Grey board');
  for(const [width,height] of [[1024,768],[820,1024],[390,844],[320,660],[740,370]]){
    await page.setViewportSize({width,height});
    for(const name of ['model','plates','sheets','export']){
      await stage(name);
      assert.deepEqual(await extent(),[],width+' '+name+' overflow '+JSON.stringify(await extent()));
      if(width===390&&name==='model')await page.screenshot({path:resolve(out,'studio-phone.png')});
    }
  }
  await page.keyboard.press('Escape');assert.ok(!await visible('#fab-card'));
}
