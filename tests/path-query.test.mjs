import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../src/js/data.js',import.meta.url),'utf8');
const section=source.slice(source.indexOf('const coverRules ='),source.indexOf('function getOverpassMirrors'));
const context={longitudeIntervals:(w,e)=>[[w,e]]};
runInNewContext(section+'\nthis.query=buildOverpassQuery; this.classify=classifySite;',context);
test('standalone path tags are retrieved and classified',()=>{
 const q=context.query(52.6,-1.1,500,{footpaths:true});
 for(const key of ['footway','cycleway']){
  assert.ok(q.includes('["'+key+'"][!"highway"]'));
  assert.equal(context.classify({[key]:'yes'}).isFootpath,true);
 }
 assert.equal(context.classify({highway:'residential',cycleway:'lane'}).isRoad,true);
});

test('additional rural vegetation tags are retrieved and classified',()=>{
 const q=context.query(52.6,-1.1,500,{green:true});
 for(const tag of ['moss_and_lichen','herbaceous_vegetation','low_vegetation','tree_cover']){
  assert.ok(q.includes(tag));
  assert.equal(context.classify({landcover:tag}).isGreen,true);
 }
 assert.equal(context.classify({landcover:'tree_cover',highway:'residential'}).isGreen,false);
});
test('wetland search and transport precedence on mixed tags',()=>{
 assert.match(context.query(52,-1,500,{green:true}),/wet_meadow/);
 assert(context.classify({wetland:'mangrove'}).isGreen);
 assert(!context.classify({highway:'path',natural:'sand'}).isBeach);
 assert(!context.classify({highway:'service',water:'river'}).isWaterA);
});
test('reduced fallback limits the expensive material query while retaining primary evidence',()=>{
 const opts={building:true,buildings:true,parking:true,green:true,plazas:true,water:true,footpaths:true,roads:true};
 const a=context.query(52,-1,500,opts),b=context.query(52,-1,500,opts,true);
 assert.ok(b.length<a.length);
 for(const token of ['"building"','"amenity"','parking_space','farmland','"highway"','"waterway"'])assert(b.includes(token));
});
