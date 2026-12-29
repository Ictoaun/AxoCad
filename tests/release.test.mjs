import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const {version:npmVersion,displayVersion:version=npmVersion}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const check=(TAG,CHANNEL,GITHUB_REF)=>spawnSync(process.execPath,['scripts/check-release.mjs'],{env:{...process.env,TAG,CHANNEL,GITHUB_REF}}).status;
test('release candidate requires matching version and correct channel',()=>{
 assert.equal(check('v'+version,'stable','refs/heads/main'),0);
 assert.equal(check('v'+version,'stable','refs/heads/development/v1.0.0'),1);
 assert.equal(check('v'+version+'-rc.1','development','refs/heads/development/v1.0.0'),0);
 assert.equal(check('v'+version+'-exp.2','experimental','refs/heads/experiment'),0);
 assert.equal(check('v'+version+'-rc.1','stable','refs/heads/main'),1);
 assert.equal(check('v999.0.0','stable','refs/heads/main'),1);
});
