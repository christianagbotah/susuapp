import {test} from 'node:test';import assert from 'node:assert/strict';import {renderWorkspacePreview} from './nginx-workspace.mjs';
const row={workspaceId:'00000000-0000-4000-8000-000000000001',slug:'sample-one',hosting:'managed',releaseSha:'a'.repeat(40),webPort:20001,apiPort:20002};
test('preview candidate binds one exact TLS host and one dedicated upstream',()=>{const conf=renderWorkspacePreview(row,'127.0.0.1');assert.match(conf,/server_name sample-one-isusu\.lightworldtech\.com;/);assert.match(conf,/if \(\$http_host != sample-one-isusu\.lightworldtech\.com\)/);assert.match(conf,/if \(\$ssl_server_name != sample-one-isusu\.lightworldtech\.com\)/);assert.match(conf,/proxy_set_header X-Forwarded-Host sample-one-isusu\.lightworldtech\.com;/);assert.doesNotMatch(conf,/default_server|\*\.lightworldtech|:3100|:4100|:20002/);assert.equal([...conf.matchAll(/proxy_pass (\S+);/g)].every(m=>m[1]==='http://127.0.0.1:20001'),true);assert.match(conf,/location \^~ \/api\/ \{ return 503; \}/);});
test('untrusted listen address and workspace identity never become configuration',()=>{for(const value of ['0.0.0.0; include other','localhost','::1'])assert.throws(()=>renderWorkspacePreview(row,value));assert.throws(()=>renderWorkspacePreview({...row,slug:'x;bad'},'127.0.0.1'));});

test('only the named internal pilot receives the enrollment route, not financial mutation access',()=>{
 assert.doesNotMatch(renderWorkspacePreview(row,'127.0.0.1'),/location = \/api\/nest\/users\/pilot-enrollment/);
 const pilot=renderWorkspacePreview({...row,slug:'lightworld-pilot'},'127.0.0.1');
 assert.match(pilot,/location = \/api\/nest\/users\/pilot-enrollment/);
 assert.match(pilot,/location \^~ \/api\/nest\/ \{\s+if \(\$request_method !~ \^\(GET\|HEAD\)\$\)/);
});
