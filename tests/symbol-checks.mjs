import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function symbolChecks(page,out){
  const snap=name=>page.locator('#axo-canvas').screenshot({path:resolve(out,'sample-'+name+'.png')});
  const before=await page.evaluate(()=>{
    loadSampleSite();
    Object.assign(state,{pitch:89.5,yaw:0,explosion:0,calloutSide:'none'});
    state.terrain.enabled=false;fitDrawing();
    const out=[];renderScene(out);
    const doc=new DOMParser().parseFromString(out.join(''),'image/svg+xml');
    const shapes=k=>Array.from(doc.querySelectorAll('[data-rail="'+k+'"]')).flatMap(el=>
      el.getAttribute('d').split('M').filter(Boolean).map(x=>x.trim().split(/ L/).map(q=>q.split(',').map(Number))));
    const lines=shapes('centrelines'),ticks=shapes('sleepers');
    // Each tick midpoint must lie on a centreline and be normal to the local tangent.
    const segments=lines.flatMap(r=>r.slice(1).map((p,i)=>[r[i],p]));
    const perpendicular=ticks.every(([[x,y],[u,v]])=>segments.some(([[a,b],[c,d]])=>{
      const dx=c-a,dy=d-b,s=dx*dx+dy*dy;
      if(!s)return false;
      const t=Math.max(0,Math.min(1,(((x+u)/2-a)*dx+((y+v)/2-b)*dy)/s));
      return Math.hypot((x+u)/2-a-dx*t,(y+v)/2-b-dy*t)<.003&&
        Math.abs((u-x)*dx+(v-y)*dy)/Math.sqrt(s)<.01;
    }));
    return {lines:lines.length,ticks:ticks.length,perpendicular,project:JSON.stringify(state),
      cad:JSON.stringify(cadTransport(state.layers,cadSitePlate())),svg:out.join(''),
      active:state.layers.filter(l=>l.visible&&l.primitives.length).length};
  });
  assert.equal(before.active,8);assert.equal(before.lines,7);
  assert(before.ticks>10&&before.perpendicular,'Rail symbol placement');
  await snap('plan');
  await writeFile(resolve(out,'Sample.json'),before.project);
  await writeFile(resolve(out,'Sample.svg'),before.svg);
  const changed=await page.evaluate(()=>{
    for(const [k,v] of [['line',1.7],['tick',7],['spacing',24]]){
      const el=document.getElementById('sl-rail-'+k);el.value=v;el.dispatchEvent(new Event('input'));
    }
    const saved=JSON.stringify(state);loadSampleSite();parseAnyJSON(saved,'styles.json');
    const out=[];renderScene(out);
    return {cad:JSON.stringify(cadTransport(state.layers,cadSitePlate())),
      settings:[state.railLineWidth,state.railTickLength,state.railSpacing],
      ticks:[...out.join('').matchAll(/data-rail="sleepers" d="([^"]+)"/g)].reduce((n,m)=>n+m[1].split('M').length-1,0)};
  });
  assert.deepEqual(changed.settings,[1.7,7,24]);assert.equal(changed.cad,before.cad);
  assert(changed.ticks>0&&changed.ticks<before.ticks);
  await page.evaluate(file=>parseAnyJSON(file,'Sample.json'),before.project);
  const views={};
  for(const [name,explosion,terrain] of [['assembled',0,false],['exploded',23,false],['terrain',0,true]]){
    views[name]=await page.evaluate(({explosion,terrain})=>{
      Object.assign(state,{pitch:38,yaw:35,explosion,calloutSide:explosion?'right':'none'});
      Object.assign(state.terrain,{enabled:terrain,showMesh:terrain,drape:true});
      fitDrawing();const v=[];renderScene(v);
      return [isTerrainDraped(),v.join('').includes('data-rail="centrelines"'),v.join('').includes('data-rail="sleepers"')];
    },{explosion,terrain});
    assert.deepEqual(views[name],[terrain,true,true]);await snap(name);
  }
  return {active:before.active,lines:before.lines,marks:before.ticks,perpendicular:before.perpendicular,changed:changed.ticks,views};
}
