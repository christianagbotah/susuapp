import {X509Certificate,createPrivateKey,createHash} from 'node:crypto';
import {createServer,connect} from 'node:tls';
import {workspaceManifest} from './workspace-manifest.mjs';
const fail=()=>{throw Error('Workspace TLS material not verified');};
const bounded=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max;
const pemPattern=/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;
// Exact SAN, time, key match and chain verification against an explicitly supplied
// trusted root using a private, ephemeral loopback TLS handshake. No DNS or
// installed Nginx changes; the caller must independently approve trust roots.
export async function verifyWorkspaceTls({row,fullchain,privateKey,trustRoots,now=new Date()}={}){
 const m=workspaceManifest(row);
 if(!bounded(fullchain,131072)||!bounded(privateKey,32768)||!bounded(trustRoots,262144)||!(now instanceof Date)||!Number.isFinite(+now)||Math.abs(Date.now()-+now)>60000)return fail();
 let leaf,certs,key;
 try{
  certs=fullchain.match(pemPattern);const roots=trustRoots.match(pemPattern);
  if(!certs?.length||certs.length>8||!roots?.length||roots.length>32||fullchain.replace(pemPattern,'').trim()||trustRoots.replace(pemPattern,'').trim())return fail();
  leaf=new X509Certificate(certs[0]);key=createPrivateKey(privateKey);
  if(leaf.ca||!leaf.checkPrivateKey(key)||leaf.checkHost(m.hostname,{subject:'never',wildcards:false})!==m.hostname||Date.parse(leaf.validFrom)>+now||Date.parse(leaf.validTo)-+now<7*86400000)return fail();
 }catch{return fail();}
 let server,client;
 try{
  const handshake=await new Promise((resolve,reject)=>{
   server=createServer({cert:fullchain,key:privateKey,minVersion:'TLSv1.2'},socket=>socket.end());
   server.on('error',reject);server.on('tlsClientError',reject);
   server.listen(0,'127.0.0.1',()=>{
    client=connect({host:'127.0.0.1',port:server.address().port,servername:m.hostname,ca:trustRoots,rejectUnauthorized:true,minVersion:'TLSv1.2',timeout:3000},()=>{
     const peer=client.getPeerCertificate();
     if(!client.authorized||!peer.raw||createHash('sha256').update(peer.raw).digest('hex')!==createHash('sha256').update(leaf.raw).digest('hex'))return reject(Error('Peer mismatch'));
     resolve(true);
    });
    client.on('error',reject);client.on('timeout',()=>reject(Error('TLS timeout')));
   });
  });
  if(!handshake)return fail();
  return Object.freeze({scope:'workspace_tls_material',workspaceId:m.workspaceId,hostname:m.hostname,releaseSha:m.releaseSha,certificateSha256:createHash('sha256').update(leaf.raw).digest('hex'),expiresAt:new Date(leaf.validTo).toISOString(),state:'verified_material',authority:'not_installation_approval',activation:'disabled'});
 }catch{return fail();}
 finally{client?.destroy();if(server?.listening)await new Promise(resolve=>server.close(resolve));}
}
