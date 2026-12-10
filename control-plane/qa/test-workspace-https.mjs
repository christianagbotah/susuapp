// Isolated loopback fixture. Never reload or read the installed Nginx configuration.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import {once} from 'node:events';
import {renderWorkspacePreview} from '../src/nginx-workspace.mjs';
import {workspaceManifest} from '../src/workspace-manifest.mjs';

const root=mkdtempSync(join(tmpdir(),'isusu-https-fixture-'));
const a={workspaceId:'00000000-0000-4000-8000-000000000001',slug:'sample-one',hosting:'managed',releaseSha:'a'.repeat(40),webPort:29441,apiPort:29442};
const b={...a,workspaceId:'00000000-0000-4000-8000-000000000002',slug:'sample-two',webPort:29443,apiPort:29444};
const hostA=workspaceManifest(a).hostname,hostB=workspaceManifest(b).hostname;
const tlsPort=29445;
const cert=join(root,'fixture.pem'),key=join(root,'fixture.key'),config=join(root,'nginx.conf');
const servers=[],seen=[];
let proxy;
async function backend(row){
 const server=http.createServer((req,res)=>{
  seen.push({slug:row.slug,method:req.method,path:req.url,host:req.headers.host,forwarded:req.headers['x-forwarded-host'],proto:req.headers['x-forwarded-proto']});
  req.resume();res.setHeader('Content-Type','application/json');res.end(JSON.stringify({tenant:row.slug}));
 });
 servers.push(server);server.listen(row.webPort,'127.0.0.1');await once(server,'listening');
}
function request({host=hostA,sni=host,path='/',method='GET'}={}){
 return new Promise((resolve,reject)=>{
  const req=https.request({hostname:'127.0.0.1',port:tlsPort,servername:sni,ca:readFileSync(cert),rejectUnauthorized:true,method,path,headers:{Host:host,'X-Forwarded-Host':'forged.invalid'},agent:false,timeout:3000},res=>{
   let body='';res.setEncoding('utf8');res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,body,headers:res.headers}));
  });
  req.on('timeout',()=>req.destroy(Error('HTTPS fixture timeout')));req.on('error',reject);req.end();
 });
}
try{
 // The single self-signed fixture covers both test hostnames. It is trusted only
 // by these requests and never installed in system trust or an origin vhost.
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+hostA,'-addext','subjectAltName=DNS:'+hostA+',DNS:'+hostB,'-keyout',key,'-out',cert],{stdio:'ignore'});
 await backend(a);await backend(b);
 for(const dir of ['client','proxy','fastcgi','uwsgi','scgi'])mkdirSync(join(root,dir));
 function fixtureConfig(row){
  const m=workspaceManifest(row);
  return renderWorkspacePreview(row,'127.0.0.1').replace('listen 127.0.0.1:443 ssl;','listen 127.0.0.1:'+tlsPort+' ssl;').replace(m.configDirectory+'/tls/fullchain.pem',cert).replace(m.configDirectory+'/tls/privkey.pem',key);
 }
 writeFileSync(config,'daemon off;\nmaster_process off;\npid '+join(root,'nginx.pid')+';\nerror_log '+join(root,'error.log')+';\nevents { worker_connections 64; }\nhttp { access_log off;\nclient_body_temp_path '+join(root,'client')+';\nproxy_temp_path '+join(root,'proxy')+';\nfastcgi_temp_path '+join(root,'fastcgi')+';\nuwsgi_temp_path '+join(root,'uwsgi')+';\nscgi_temp_path '+join(root,'scgi')+';\n'+fixtureConfig(a)+'\n'+fixtureConfig(b)+'\n}\n');
 execFileSync('nginx',['-p',root+'/','-c',config,'-t'],{stdio:'pipe'});
 proxy=spawn('nginx',['-p',root+'/','-c',config],{stdio:'ignore'});
 let first;
 for(let i=0;i<30;i++){if(proxy.exitCode!==null)throw Error('Fixture Nginx exited');try{first=await request();break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.equal(first?.status,200);assert.equal(JSON.parse(first.body).tenant,a.slug);
 const second=await request({host:hostB});assert.equal(second.status,200);assert.equal(JSON.parse(second.body).tenant,b.slug);
 assert.match(second.headers['cache-control'],/no-store/);
 const before=seen.length;
 assert.equal((await request({host:hostB,sni:hostA})).status,421);
 assert.equal((await request({host:hostA,sni:hostB})).status,421);
 assert.equal((await request({host:hostA,sni:hostA,path:'/api/payments/charge',method:'POST'})).status,503);
 assert.equal((await request({host:hostB,path:'/api/nest/loans',method:'POST'})).status,405);
 assert.equal((await request({host:hostB,path:'/api/nest/auth/login'})).status,405);
 assert.equal(seen.length,before,'Rejected requests reached an upstream');
 const allowed=await request({host:hostB,path:'/api/nest/auth/login',method:'POST'});assert.equal(allowed.status,200);
 assert.deepEqual(seen.at(-1),{slug:b.slug,method:'POST',path:'/api/nest/auth/login',host:hostB,forwarded:hostB,proto:'https'});
 console.log('PASS isolated Nginx HTTPS, exact Host/SNI, per-tenant upstreams, no-store, payment and mutation denial');
}finally{
 if(proxy&&proxy.exitCode===null){const exited=once(proxy,'exit');proxy.kill('SIGTERM');await exited;}
 for(const server of servers){if(server.listening)await new Promise(resolve=>server.close(resolve));}
 // Delete only this process-created ephemeral test directory.
 rmSync(root,{recursive:true,force:true});
}
