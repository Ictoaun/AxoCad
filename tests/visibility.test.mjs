import assert from "node:assert/strict";
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const render=runInNewContext(readFileSync("src/js/visibility.js","utf8")+'\nvisibleArchitecture',{clamp:(x,a,b)=>Math.min(b,Math.max(a,x))});
function plane(x,width,z,id){
 const pts=[[x,0],[x+width,0],[x+width,40],[x,40]].map(([x,y])=>({x,y,depth:z(x)}));
 return {pts,id,avgD:pts.reduce((a,p)=>a+p.depth,0)/4};
}
test('visible intersection splits two crossing planes where depth changes',()=>{
 const q=render([plane(0,80,x=>x,'slope'),plane(0,80,()=>39,'level')],100,80,'iso',1);
 assert.equal(q.length,2);
 const cut=q[1].cuts[0][0];
 assert.ok(cut.some(p=>Math.abs(p.x-39)<1e-8));
 assert.ok(cut.every(p=>p.x<=39.00001));
});
test('local overlap wins over centroid order, and backfaces stay hidden',()=>{
 const back=plane(0,100,x=>x,'long'),near=plane(0,10,()=>12,'near');
 const away=plane(0,100,()=>500,'reverse');away.pts.reverse();
 assert.equal(render([near,away,back],110,60,'iso',1).map(f=>f.id).join(),'long,near');
});
