import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {cloudflareReader} from './cloudflare-reader.mjs';
const directory='/etc/isusupro-control-plane/credentials';
function credential(slot){const parent=lstatSync(directory),path=join(directory,slot),file=lstatSync(path);if(!parent.isDirectory()||parent.isSymbolicLink()||parent.uid!==0||(parent.mode&0o077)!==0||!file.isFile()||file.isSymbolicLink()||file.uid!==0||file.nlink!==1||(file.mode&0o077)!==0||file.size<1||file.size>4096)throw new Error('Protected credential slot unavailable');return readFileSync(path,'utf8').trim();}
try{if(process.getuid?.()!==0)throw new Error('Authorized server administrator required');const reader=cloudflareReader({token:credential('cloudflare-api-token'),zoneId:credential('cloudflare-zone-id')});const result=await reader.verifyZone();console.log(JSON.stringify(result));}catch{console.error('Cloudflare zone read verification unavailable; no credential or provider response disclosed');process.exitCode=1;}
