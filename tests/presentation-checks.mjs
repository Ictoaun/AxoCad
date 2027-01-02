import assert from "node:assert/strict";

export async function presentationChecks(page){
  const r=await page.evaluate(()=>{
    loadSampleSite();
    Object.assign(state,{explosion:0,pitch:28,yaw:43,showShadows:false,showPlates:true,calloutSide:"right"});
    fitDrawing();
    const snapshots=[];
    function inspect({w,h,model,rows}){
      const axis=(model.bottom+model.top)/2;
      const mid=(rows[0].y+rows.at(-1).y+rows.at(-1).h)/2;
      const overflow=rows.some((a,i)=>a.x<0||a.y<0||a.x+a.w>w||a.y+a.h>h||i&&rows[i-1].y+rows[i-1].h>a.y+.001);
      return {overflow,delta:Math.abs(mid-axis),rows:rows.length,column:new Set(rows.map(a=>a.x)).size};
    }
    for(const paper of Object.keys(paperMM))for(const angle of ["landscape","portrait"]){
      const spec=previewSpec({...sheetSpec(paper,angle,150),margin:8,layout:"fit",reports:[]},580);
      paintSheet(spec);
      snapshots.push({paper,angle,...inspect(spec.reports[0])});
    }
    const square=projectRim(false,cameraProjector()).flatMap(x=>x.corners).length;
    state.siteClipShape="circle";
    const circle=projectRim(false,cameraProjector()).flatMap(x=>x.corners).length;
    state.siteClipShape="square";
    const f=sheetSpec("A3","landscape",96),spec={...f,layout:"plan",denominator:2000,reports:[]};
    paintSheet(spec);
    const pageMM=spec.reports[0].pxPerSlab*96*f.mmW/f.width;
    let error;
    try{paintSheet({...spec,denominator:5});}catch(e){error=e.message;}
    const first=captureFrame();
    Object.assign(state,{explosion:46,calloutSide:"left",yaw:11,calloutOffsets:{},calloutGroupOffset:{x:.01,y:0}});
    state.layers[1].visible=false;
    fitDrawing();
    const dy=lastCalloutHitAreas.map(a=>Math.abs(a.y+a.h/2-a.anchorY));
    const second=captureFrame();
    state.sheetFrames=[first,second];state.sheetMarginMM=8;
    const saved=JSON.stringify(state);
    parseAnyJSON(saved,"two-views.json");
    const check=JSON.stringify([captureFrame(),state.panX,state.panY,state.zoom]);
    const pair=previewSpec({...f,layout:"views",margin:8,reports:[]});
    paintSheet(pair);
    const unchanged=check===JSON.stringify([captureFrame(),state.panX,state.panY,state.zoom]);
    const [a,b]=pair.reports;
    return {snapshots,square,circle,pageMM,error,dy,unchanged,panels:[a.rows.length,b.rows.length],
      left:b.rows.every(p=>p.x<b.w/2),right:a.rows.every(p=>p.x>a.w/2),margin:state.sheetMarginMM};
  });
  for(const s of r.snapshots){
    assert.equal(s.rows,8);
    assert.ok(!s.overflow&&s.delta<.01&&s.column===1,JSON.stringify(s));
  }
  assert.equal(r.square,1);assert.equal(r.circle,0);
  assert.match(r.error,/Locked plan scale/);assert.ok(Math.abs(r.pageMM-120)<.001);
  assert.deepEqual(r.panels,[8,7]);assert.equal(r.margin,8);
  assert.ok(r.unchanged&&r.left&&r.right,JSON.stringify(r.panels));
  assert.ok(Math.max(...r.dy)<.01,JSON.stringify(r.dy));
  return r;
}
