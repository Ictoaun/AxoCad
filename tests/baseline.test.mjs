import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('immutable Contour baseline',()=>assert.equal(createHash('sha256').update(read('baseline/AxoCAD_Atlas_Contour.html')).digest('hex'),'afc74d1529d28fb139cf0cfab30fd07be4181de8c0073e580e6c4ae49a161343'));
test('generated classic script parses',()=>{const html=read('dist/AxoCAD.html').toString();const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];assert.ok(scripts.length);for(const s of scripts)new Script(s[1]);});
test('initial revision byte-for-byte reconstruction',{skip:process.env.CHECK_BASELINE!=='1'},()=>assert.deepEqual(read('dist/AxoCAD.html'),read('baseline/AxoCAD_Atlas_Contour.html')));
