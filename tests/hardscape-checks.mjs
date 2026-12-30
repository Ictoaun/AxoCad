import assert from 'node:assert/strict';
import {synthetic} from './fixtures/synthetic.mjs';

export async function hardscapeChecks(page){
  const report=await page.evaluate(f=>{
    const old=parseOSMElements(f.elements,f.lat,f.lon,f.radius).layers;
    const get=(a,k)=>a.find(l=>l.kind===k);
    const saved=JSON.stringify(state);
    Object.assign(get(old,'parking'),{visible:false,customColor:true,color:'#aabbcc'});
    Object.assign(get(old,'plaza'),{visible:true,customColor:true,color:'#443322',opacity:.65});
    const archive={layers:old,siteRadiusM:f.radius,calloutOffsets:{'plaza|Plaza':{x:.4,y:.1}}};
    const rows=[];
    for(const layers of [old,old.filter(l=>l.kind!=='rail')]){
      parseAnyJSON(JSON.stringify({...archive,layers}));
      const hard=get(state.layers,'hardscape'),file=JSON.stringify(state);
      parseAnyJSON(file);
      const config=activeFabricationOptions({...fabDefaults,actions:{parking:"recess",plaza:"cut"},relief:{parking:-2}});
      rows.push({kinds:state.layers.map(l=>l.kind),visible:hard.visible,colour:hard.color,opacity:hard.opacity,
        offset:state.calloutOffsets['hardscape|Hardscape'].x,stored:hard.legacyStyles.length,
        areas:hard.primitives.map(p=>[p.surfaceClass,p.surfaceMaterial]).sort(),
        repeat:JSON.stringify(hard)===JSON.stringify(get(state.layers,'hardscape')),
        paths:cadPlan().paths.filter(p=>p.layer==='Hardscape').length,
        op:config.actions.hardscape,depth:config.relief.hardscape});
    }
    parseAnyJSON(saved);
    return rows;
  },synthetic());
  for(const row of report)assert.deepEqual(row,{kinds:['water','beach','green','hardscape','footpath','road','rail','building'],
    visible:true,colour:'#443322',opacity:.65,offset:.4,stored:2,areas:[['parking','asphalt'],['plaza','paving_stones']],
    repeat:true,paths:2,op:'recess',depth:-2});
}
