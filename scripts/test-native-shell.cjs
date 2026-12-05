const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const run=(url)=>spawnSync(process.execPath,['scripts/build-native-shell.mjs'],{env:{...process.env,APP_SERVER_URL:url,ISUSU_NATIVE_DEV:'0'},encoding:'utf8'});
for(const url of ['http://example.invalid','https://u:p@example.invalid','https://example.invalid/path','https://example.invalid/?x=1','https://example.invalid/#x','javascript:alert(1)'])assert.notEqual(run(url).status,0,url);
assert.equal(run('https://example.invalid').status,0);
const html=readFileSync('dist/index.html','utf8'), js=readFileSync('dist/bootstrap.js','utf8');
assert.match(html,/<script src="bootstrap\.js" defer><\/script>/);assert.doesNotMatch(html,/onclick=|<script>\s*|Pending collections are saved/);assert.match(js,/https:\/\/example\.invalid/);assert.match(js,/credentials:'omit'/);assert.match(js,/controller\.abort/);assert.equal(spawnSync(process.execPath,['--check','dist/bootstrap.js']).status,0);
console.log('Native shell validation passed: 6 rejected origins, secure bootstrap and retry');
