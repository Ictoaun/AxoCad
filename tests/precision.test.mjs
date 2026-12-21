import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const part=(name,a,b)=>{
 const s=readFileSync('src/js/'+name+'.js','utf8');
 return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
};
const c={clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),URLSearchParams,AbortController,setTimeout,clearTimeout};
runInNewContext(part('terrain-analysis','const regionalDEMCache','async function fetchRealDEM')+part('parsers','function repairSiteRing','function isSimpleRing'),c);
test('adaptive grids, regional bounds and global fallback',()=>{
 assert.equal(c.demRegion(52.63,-1.14),'ea');
 assert.equal(c.demRegion(40.7,-74),'usgs');
 assert.equal(c.demRegion(-33,151),'');
 assert.equal(c.adaptiveDEMSize(500,'ea'),65);
 assert.equal(c.adaptiveDEMSize(2500,''),65);
 assert.equal(c.adaptiveDEMSize(120,''),25);
});
test('Terrarium centre, edge, bilinear ramp and transparency',()=>{
 const px=[128,0,0,255,128,10,0,255,128,20,0,255,128,30,0,255];
 assert.equal(c.sampleTerrarium(px,2,2,1,1),15);
 assert.equal(c.sampleTerrarium(px,2,2,0,0),0);
 assert.equal(c.sampleTerrarium(px,2,2,2,2),30);
 px[3]=0;assert.throws(()=>c.sampleTerrarium(px,2,2,1,1),/Missing/);
});
test('duplicate and spike repair preserves corners and rejects corrupt rings',()=>{
 const a=[[0,0],[3,0],[3,3],[0,3]];
 assert.deepEqual(Array.from(c.repairSiteRing([a[0],a[0],a[1],[4,1],a[1],a[2],a[3],a[0]])),a);
 assert.equal(c.repairSiteRing([...a,[0,NaN]]).length,0);
});
function fixture(n,bounds){
 const [w,s,e,north]=bounds;
 const b=Buffer.alloc(512+n*n*4);
 b.write('II');b.writeUInt16LE(42,2);b.writeUInt32LE(8,4);
 const entries=[[256,3,n],[257,3,n],[258,3,32],[259,3,1],[273,4,512],[277,3,1],[278,4,n],[279,4,n*n*4],[339,3,3],[33550,12,256,3],[33922,12,280,6],[34735,3,340,8]];
 b.writeUInt16LE(entries.length,8);
 entries.forEach(([tag,type,value,len=1],i)=>{const p=10+i*12;b.writeUInt16LE(tag,p);b.writeUInt16LE(type,p+2);b.writeUInt32LE(len,p+4);b.writeUInt32LE(value,p+8);});
 [(e-w)/n,(north-s)/n,0,0,0,0,w,north,0].forEach((v,i)=>b.writeDoubleLE(v,256+i*8));
 [1,1,0,1,2048,0,1,4326].forEach((v,i)=>b.writeUInt16LE(v,340+i*2));
 for(let i=0;i<n*n;i++)b.writeFloatLE(i,512+i*4);
 return b;
}
test('GeoTIFF orientation, grid alignment, truncation and NoData',()=>{
 const bounds=[-1,52,0,53],b=fixture(3,bounds);
 assert.deepEqual([...c.decodeElevationTIFF(b,3,bounds)],[0,1,2,3,4,5,6,7,8]);
 assert.throws(()=>c.decodeElevationTIFF(b,3,[-1,51,0,52]),/alignment/);
 assert.throws(()=>c.decodeElevationTIFF(b.subarray(0,520),3,bounds));
 b.writeFloatLE(-9999,516);assert.throws(()=>c.decodeElevationTIFF(b,3,bounds),/Missing/);
});
test('USGS requests have centred pixels, exact extent and bounded reuse',async()=>{
 let requests=0;
 c.boundedPayload=async url=>{
  requests++;
  const q=new URL(url).searchParams;
  assert.equal(q.get('adjustAspectRatio'),'false');
  const bounds=q.get('bbox').split(',').map(Number);
  assert.deepEqual(bounds,[-77,38.5,-71,41.5]);
  return fixture(3,bounds);
 };
 for(let i=0;i<2;i++)assert.equal((await c.regionalDEM('usgs',40,-74,1,2,3))[4],4);
 assert.equal(requests,1);
});
