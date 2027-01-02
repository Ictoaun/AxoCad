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
    return [[1.2,0,80,0],[2.1,47,36,28],[1.7,143,55,-37],[.05,0,80,0],[.09,0,80,0]].map(([zoom,yaw,pitch,panX])=>{
      Object.assign(state,{zoom,yaw,pitch,panX,panY:5});
      const v=[];renderScene(v);
      const doc=new DOMParser().parseFromString(v.join(''),'image/svg+xml');
      const parse=k=>doc.querySelector('[data-rail="'+k+'"]').getAttribute('d').split('M').slice(1).map(t=>t.trim().split(/[ L,]+/).map(Number));
      const [[a,b,c,d]]=parse('centrelines'),dx=c-a,dy=d-b;
      if(doc.querySelector('[data-rail="sleepers"]')?.getAttribute("opacity")!=="1")throw Error("Missing or faded sleeper");
      return parse('sleepers').map(([x,y,u,v])=>Math.round(48*((.5*(x+u)-a)*dx+(.5*(y+v)-b)*dy)/(dx*dx+dy*dy)*100)/100);
    });
  });
  for(const values of camera)assert.deepEqual(values,[3,9,15,21,27,33,39,45]);
  const surfaces=await page.evaluate(()=>{
    const layer=(kind,primitives=[])=>({kind,primitives});
    const box=(x,y,w,h)=>({type:'poly',points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]});
    const items=['green','plaza','parking','water','building','road','footpath','rail','beach'];
    const q={counts:{},layers:items.map(k=>layer(k))};
    const target=k=>q.layers.find(l=>l.kind===k);
    const s=48/2500;
    const candidate=(x,y,w,h)=>box(s*x,s*y,s*w,s*h);
    const v={layers:[layer('parking',[candidate(0,0,2.4,5)]),layer('plaza',[candidate(0,0,10,5)]),
      layer('green',[candidate(25,0,1.5,30)])]};
    target('building').primitives=[candidate(4,1,3,3)];
    const audit={};
    supplementVectorAreas(q,v,2500,'square',ALL_SITE_FILTERS,audit);
    const area=k=>target(k).primitives.reduce((a,p)=>a+waterFaceArea(p),0)/s**2;
    const ring=Array.from({length:33},(_,i)=>[12*Math.cos(i*Math.PI/16),12*Math.sin(i*Math.PI/16)]);
    const loop=cadTransport([layer("road",[{type:"polyline",points:ring,widthM:3},{type:"polyline",points:[[12,0],[40,0]],widthM:5}])],cadSitePlate(),1,false,1).road;
    return {m2:['parking','plaza','green'].map(k=>Math.round(100*area(k))/100),
      roundabout:loop.length===1&&loop[0].length===2&&!fabInside(loop,0,0)&&fabInside(loop,12,0)};
  });
  assert.deepEqual(surfaces,{m2:[12,29,45],roundabout:true});
  return {...r,camera,surfaces};
}
