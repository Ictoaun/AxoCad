import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function stabilityChecks(page,out){
  const f=JSON.parse(await readFile(new URL('./fixtures/leicester-canal.json',import.meta.url)));
  const r=await page.evaluate(f=>{
    const site=parseOSMElements(f.elements,f.lat,f.lon,f.radius,f.shape,ALL_SITE_FILTERS);
    replaceSceneLayers(site.layers,'Leicester canal',{siteRadiusM:f.radius,siteClipShape:f.shape,resetTerrain:true,fit:true});
    Object.assign(state,{explosion:0,calloutSide:'none',zoom:24,yaw:-36,pitch:48});
    const P=project3D(4.97,9.95,0),s=Math.min(viewport.clientWidth,viewport.clientHeight)*state.zoom/205;
    Object.assign(state,{panX:-P.x*s,panY:-P.y*s});
    const m=masterSite(),decks=deckSurfaces(m.bridgeLayers,m.plate,()=>0,false,1,1,m.approaches);
    const area=polys=>polys.reduce((a,[r,...h])=>a+Math.abs(signedPolyArea(r))-h.reduce((s,q)=>s+Math.abs(signedPolyArea(q)),0),0)*getMetersPerSlab()**2;
    const diff={};
    for(const kind of ['road','footpath']){
      const rings=layers=>layers.find(l=>l.kind===kind).primitives.map(cadFace);
      const coverage=joinProfiles(rings(m.ground),decks.filter(d=>d.layer.kind===kind).map(d=>d.poly));
      diff[kind]=area(subtractProfiles(rings(m.layers),coverage))+area(subtractProfiles(coverage,rings(m.layers)));
    }
    const visibleWater=fabInside(m.ground.find(l=>l.kind==='water').primitives.map(cadFace),4.97,9.95);
    const initial=JSON.stringify(cadPlan().paths);
    const saved={...state};
    Object.assign(state,{zoom:.1,pitch:27,yaw:172,explosion:21,roadWidthScale:1.7,heightScale:3});
    const fixed=JSON.stringify(cadPlan().paths)===initial;
    Object.assign(state,saved);renderScene();
    const tile=(x,a,b,brunnel='bridge')=>({x,y:1,z:3,layers:[{extent:4096,name:'transportation',
      features:[{properties:{class:'primary',brunnel},type:2,parts:[[[a,2000+x*.5],[b,2000+x*.5]]]}]}]});
    const edges=(type)=>tilesToElements([tile(2,4000,4115),tile(3,-20,200,type)]).map(e=>e.geometry);
    const seam=t=>t[0].at(-1).lat===t[1][0].lat;
    return {diff,fixed,visibleWater,abutments:decks.map(d=>d.abutments.length),seam:seam(edges('bridge')),distinct:!seam(edges(''))};
  },f);
  assert.ok(Object.values(r.diff).every(a=>a<.001),JSON.stringify(r));
  assert.ok(r.fixed&&r.visibleWater&&r.seam&&r.distinct,JSON.stringify(r));
  assert.deepEqual(r.abutments,[2,2]);
  await page.locator('#axo-canvas').screenshot({path:resolve(out,'canal.png')});
  const camera=await page.evaluate(()=>{
    state.siteRadiusM=48;
    const rail=state.layers.find(l=>l.kind==='rail');
    rail.primitives=[{type:'polyline',points:[[-24,2],[24,2]],widthM:3}];
    state.layers=[rail];rail.visible=true;
    Object.assign(state,{railSpacing:6,calloutSide:'none',explosion:0});
    return [[1.2,0,80,0],[2.1,47,36,28],[1.7,143,55,-37]].map(([zoom,yaw,pitch,panX])=>{
      Object.assign(state,{zoom,yaw,pitch,panX,panY:5});
      const v=[];renderScene(v);
      const doc=new DOMParser().parseFromString(v.join(''),'image/svg+xml');
      const parse=k=>doc.querySelector('[data-rail="'+k+'"]').getAttribute('d').split('M').slice(1).map(t=>t.trim().split(/[ L,]+/).map(Number));
      const [[a,b,c,d]]=parse('centrelines'),dx=c-a,dy=d-b;
      return parse('sleepers').map(([x,y,u,v])=>Math.round(48*((.5*(x+u)-a)*dx+(.5*(y+v)-b)*dy)/(dx*dx+dy*dy)*100)/100);
    });
  });
  for(const values of camera)assert.deepEqual(values,[3,9,15,21,27,33,39,45]);
  return {...r,camera};
}
