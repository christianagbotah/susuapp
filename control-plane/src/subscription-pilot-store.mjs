import {constants,openSync,closeSync,fstatSync,lstatSync,mkdirSync,readFileSync,writeFileSync,fsyncSync,renameSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {newPilot} from './subscription-pilot.mjs';
const root='/var/lib/isusupro-subscription-pilot';
// Exclusive operating-system lock must be held by the invoking operator wrapper.
export function protectedPilotStore(directory=root,{uid=process.getuid?.(),kind='direct',factory=newPilot}={}){
 if(uid!==0||process.getuid?.()!==uid)throw Error('Root-only pilot store required');
 try{mkdirSync(directory,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
 const d=lstatSync(directory);if(!d.isDirectory()||d.isSymbolicLink()||d.uid!==uid||(d.mode&0o777)!==0o700)throw Error('Unsafe pilot directory');
 if(!['direct','online'].includes(kind)||typeof factory!=='function')throw Error('Invalid pilot slot');
 const path=join(directory,kind==='direct'?'pilot.json':'online-pilot.json');
 function load(){
  let fd;
  try{fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);}catch(e){if(e.code==='ENOENT')return null;throw Error('Pilot state cannot be read');}
  try{const st=fstatSync(fd);if(!st.isFile()||st.uid!==uid||st.nlink!==1||(st.mode&0o777)!==0o600||st.size<1||st.size>32768)throw Error('Unsafe pilot state');return JSON.parse(readFileSync(fd,'utf8'));}finally{closeSync(fd);}
 }
 function syncDir(){const fd=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(fd);}finally{closeSync(fd);}}
 function write(path,p){const fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);try{writeFileSync(fd,JSON.stringify(p)+'\n');fsyncSync(fd);}finally{closeSync(fd);}}
 return {load,prepare(){const p=factory();write(path,p);syncDir();return p;},save(p){if(!load())throw Error('Pilot not initialized');const temp=join(directory,'.pilot-'+randomUUID());try{write(temp,p);renameSync(temp,path);syncDir();}finally{try{unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')throw e;}}}};
}
