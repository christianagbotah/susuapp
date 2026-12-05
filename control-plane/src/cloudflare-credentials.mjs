import fs from 'node:fs';
import {join} from 'node:path';
export const directory='/etc/lightworld/credentials/cloudflare/lightworldtech.com';
const ancestors=['/etc/lightworld','/etc/lightworld/credentials','/etc/lightworld/credentials/cloudflare',directory];
const formats={'cloudflare-api-token':/^[A-Za-z0-9_-]{20,256}$/,'cloudflare-zone-id':/^[a-f0-9]{32}$/i};
const fail=()=>{throw Error('Protected centralized Cloudflare credential unavailable');};
/** Administrative read only. No environment fallback, legacy alias, creation, rotation or output. */
export function readCloudflareCredentials({io=fs,uid=process.getuid?.()}={}){
 try{if(uid!==0)fail();for(const path of ancestors){const s=io.lstatSync(path);if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==0||s.gid!==0||(s.mode&0o7777)!==0o700)fail();}
  function read(slot){const path=join(directory,slot),before=io.lstatSync(path);const valid=s=>s.isFile()&&!s.isSymbolicLink()&&s.uid===0&&s.gid===0&&s.nlink===1&&(s.mode&0o7777)===0o600&&s.size>0&&s.size<=4096;if(!valid(before))fail();const fd=io.openSync(path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{const s=io.fstatSync(fd);if(!valid(s)||s.dev!==before.dev||s.ino!==before.ino)fail();const value=io.readFileSync(fd,'utf8').trim();if(!formats[slot].test(value))fail();return value;}finally{io.closeSync(fd);}}
  return {token:read('cloudflare-api-token'),zoneId:read('cloudflare-zone-id')};
 }catch{fail();}
}
