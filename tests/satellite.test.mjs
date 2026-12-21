import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../src/js/exports.js',import.meta.url),'utf8');
const chunk=source.slice(source.indexOf('    const IO_COLORS='),source.indexOf('    async function readFusedCover'));
const c={clamp:(n,a,b)=>Math.max(a,Math.min(b,n))};
runInNewContext(chunk+'\nthis.fuse=fuseClassifications;this.classify=classifyRaster;this.io=IO_PALETTE;this.esa=ESA_PALETTE;',c);
const raster=(source,classes)=>({source,provider:source,size:3,classes:Uint8Array.from(classes)});
test('consensus, unknown, and conflicting satellite classes are distinguished',()=>{
 const a=raster('io',[1,2,1,2,1,0,4,3,0]),b=raster('esa',[1,2,3,1,0,2,4,3,0]);
 const f=c.fuse(a,b);
 assert.deepEqual([...f.classes],[1,2,0,0,1,2,0,0,0]);
 assert.deepEqual([...f.origin],[3,3,0,0,1,2,0,0,0]);
 assert.equal(f.agree,2);assert.equal(f.single,2);assert.equal(f.conflict,2);assert.equal(f.waterConflict,1);assert.equal(f.unknown,1);assert.equal(f.ambiguous,2);
});
test('provider outage falls back to real vegetation and water, not unknown paving or bare ground',()=>{
 const f=c.fuse(null,raster('esa',[1,2,3,4,0,0,0,0,0]));
 assert.deepEqual([...f.classes],[1,2,0,0,0,0,0,0,0]);
 assert.deepEqual([...f.origin],[2,2,0,0,0,0,0,0,0]);
 assert.equal(c.fuse(null,{size:100,classes:[1]}),null);
 assert.throws(()=>c.fuse(raster('io',Array(9).fill(1)),{source:'esa',size:2,classes:[1,1,1,1]}),/Incompatible/);
});
test('palette validation accepts actual opaque land-cover colours only',()=>{
 const pixels=Uint8Array.from([0,100,200,255,0,100,0,255,255,255,76,255,240,150,255,255,250,0,0,255,180,180,180,255,1,2,3,255,0,100,0,128,0,100,200,0]);
 assert.deepEqual([...c.classify({size:3,pixels},c.esa)],[2,1,1,1,3,4,0,0,0]);
 const io=Uint8Array.from([0,100,200,255,0,100,0,255,255,255,76,255,0,150,160,255,255,0,0,255,128,128,128,255,200,200,200,255,255,255,255,255,255,187,34,255]);
 assert.deepEqual([...c.classify({size:3,pixels:io},c.io)],[2,1,1,1,3,4,0,3,1]);
 assert.equal(c.classify({size:4,pixels:io},c.io),null);
});
test('classification fusion remains bounded at maximum production grid size',()=>{
 const size=320,a=new Uint8Array(size*size).fill(1),b=a.slice();
 const t=performance.now(),f=c.fuse({size,classes:a},{size,classes:b});
 assert.equal(f.agree,size*size);assert.ok(performance.now()-t<1000);
});
