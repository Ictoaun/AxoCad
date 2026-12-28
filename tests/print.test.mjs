import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const code=readFileSync(new URL('../src/js/print.js',import.meta.url),'utf8');
const {printAudit,printPack,printContacts}=runInNewContext(code+'\n({printAudit,printPack,printContacts})');
const vertices=[0,0,0,1,0,0,0,1,0,0,0,1];
const faces=[0,2,1,0,1,3,0,3,2,1,2,3];
const audit=(f,v=vertices)=>printAudit({
  status:()=>'NoError',isEmpty:()=>false,
  getMesh:()=>({numProp:3,vertProperties:new Float32Array(v),triVerts:new Uint32Array(f)})
},'sample','terrain','PLA');

test('print audit rejects open, repeated, reversed, degenerate and invalid geometry',()=>{
 const good=audit(faces);
 assert.equal(good.checks.volumeMm3,1/6);
 assert.equal(good.checks.open+good.checks.degenerate+good.checks.nonManifold+good.checks.winding,0);
 for(const f of [faces.slice(3),faces.concat(faces.slice(0,3)),faces.slice().reverse(),faces.concat([0,1,1])])
   assert.throws(()=>audit(f),/failed mesh checks/);
 assert.throws(()=>audit(faces,[NaN,...vertices.slice(1)]),/invalid vertices/);
});

test('grounding to the STL origin can collapse distinct coordinates',()=>{
 const vv=[...vertices,1+1e-7,0,0];
 const r=printContacts(vv,[0,2,1,0,4,3,0,3,2,1,2,3],[-100,0,0]);
 assert.equal(r.welded,1);
});

test('bed packing splits stocks, respects dimensions and leaves oversize parts unplaced',()=>{
 const pieces=['PLA','PLA','Resin','PLA'].map((material,i)=>({material,id:String(i),lo:[-5,1,-2],size:[20,20,i===3?13:12]}));
 const r=printPack(pieces,{width:46,length:24,height:12,minimum:1,spacing:2});
 assert.equal(r.beds.length,2);
 assert.equal(r.errors.length,1);
 assert.equal(pieces[3].shift,null);
 assert.deepEqual(pieces.map(p=>p.bed),[1,1,2,null]);
 assert.deepEqual([...pieces[1].shift],[29,1,2]);
});
