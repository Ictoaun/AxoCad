import assert from 'node:assert/strict';
export async function structureChecks(page){
 const report=await page.evaluate(()=>{
  const way=(id,x,y,w,d,tags)=>({type:'way',id,tags,geometry:[[x,y],[x+w,y],[x+w,y+d],[x,y+d],[x,y]].map(([a,b])=>({lon:a/111320,lat:b/111320}))});
  const wheel=way(1,-30,-2,60,4,{attraction:'big_wheel',height:'62',min_height:'2',building:'yes','building:part':'no'});
  const parts=[2,16,56].map((z,i)=>way(2+i,-29+i*22,-1,4,2,{'building:part':'yes',min_height:String(z),height:String(z+3)}));
  const tower=way(8,-10,12,4,5,{man_made:'chimney',height:'29'});
  const parse=arr=>parseOSMElements(arr,0,0,80);
  const buildings=site=>site.layers.find(l=>l.kind==='building').primitives;
  const detailed=parse([wheel,...parts,tower]);
  const fallback=parse([wheel]),rim=buildings(fallback)[0];
  const incomplete=parse([{...wheel,tags:{attraction:'big_wheel',building:'yes'}}]);
  const mesh=buildExtrudedFaces(rim,0,1,true),edges=new Map(),pts=[];
  for(const {pts3} of mesh.walls){
   for(let j=0;j<pts3.length;j++){
    const a=pts3[j],b=pts3[(j+1)%pts3.length],k=[a.join(),b.join()].sort().join('/');
    pts.push(a);edges.set(k,(edges.get(k)||0)+1);
   }
  }
  const court={points:[[0,0],[5,0],[5,5],[0,5]],holes:[[[1,1],[1,4],[4,4],[4,1]]],roofShape:'dome',roofH:2,h:4};
  const extension={...court,holes:[],points:[[0,0],[5,0],[5,4.85],[4,4.85],[4,5],[0,5]],roofShape:'gabled'};
  return {represented:detailed.counts.nonSolidEnvelopes,parts:buildings(detailed).filter(p=>p.structuralParent==='way:1').length,
   envelopes:buildings(detailed).filter(p=>p.sourceRef==='way:1').length,chimneys:buildings(detailed).filter(p=>p.structure==='chimney').length,
   schematic:rim.schematicWheel,badEdges:[...edges.values()].filter(v=>v!==2).length,faces:mesh.walls.length,
   open:Math.min(...pts.map(([x,y,z])=>Math.hypot(x,z-(rim.h+rim.minH)/2)))/((rim.h-rim.minH)/2),
   unresolved:incomplete.counts.unresolvedStructures,courtWalls:buildExtrudedFaces(court,0,1,true).walls.length,
   perimeter:buildExtrudedFaces(extension,0,1,true).walls.length};
 });
 console.log('Structures',report);
 assert.equal(report.represented,1);assert.equal(report.envelopes,0);assert.equal(report.parts,3);
 assert.equal(report.chimneys,1);assert.equal(report.unresolved,1);
 assert.equal(report.schematic,true);assert.equal(report.badEdges,0);
 assert.ok(report.faces===256&&report.open>.9);
 assert.equal(report.courtWalls,8);assert.equal(report.perimeter,6);
 return report;
}
