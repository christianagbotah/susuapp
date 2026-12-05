import { lstatSync, openSync, writeFileSync, fchmodSync, fchownSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
/** Atomic handoff of bounded non-sensitive aggregate status. Caller provides a protected, pre-existing directory. */
export function publishCorporateSnapshot(directory, snapshot, {uid=0,gid}={}){
 const dir=lstatSync(directory);
 if(!dir.isDirectory()||dir.isSymbolicLink()||dir.uid!==uid||dir.gid!==gid||(dir.mode&0o777)!==0o750)throw Error('Protected snapshot directory required');
 const destination=join(directory,'isusupro.json');
 try{const current=lstatSync(destination);if(!current.isFile()||current.isSymbolicLink()||current.uid!==uid||current.gid!==gid||current.nlink!==1||(current.mode&0o777)!==0o640)throw Error('Unexpected snapshot destination');}catch(e){if(e.code!=='ENOENT')throw e;}
 const keys=['version','product','observedAt','scope','limit','requests','managed','clientHosted','pendingSubscriptions','needsReview','rehearsalComplete','commercialActivation'];
 if(!snapshot||Object.keys(snapshot).length!==keys.length||keys.some(k=>!Object.hasOwn(snapshot,k))||snapshot.version!==1||snapshot.product!=='isusupro'||snapshot.scope!=='bounded_rehearsal_inventory'||snapshot.limit!==100||snapshot.commercialActivation!=='disabled'||typeof snapshot.observedAt!=='string'||!Number.isFinite(Date.parse(snapshot.observedAt)))throw Error('Unexpected aggregate contract');
 for(const k of keys.slice(5,11))if(!Number.isSafeInteger(snapshot[k])||snapshot[k]<0||snapshot[k]>100)throw Error('Unexpected aggregate counts');
 if(snapshot.managed+snapshot.clientHosted!==snapshot.requests||snapshot.pendingSubscriptions>snapshot.requests||snapshot.needsReview+snapshot.rehearsalComplete>snapshot.requests)throw Error('Inconsistent aggregate counts');
 const bytes=JSON.stringify(snapshot)+'\n';if(Buffer.byteLength(bytes)>8192)throw Error('Snapshot too large');
 const temporary=join(directory,'.isusupro-'+randomUUID()+'.tmp');let fd,created=false;
 try{fd=openSync(temporary,'wx',0o600);created=true;writeFileSync(fd,bytes);fchownSync(fd,uid,gid);fchmodSync(fd,0o640);fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(temporary,destination);created=false;const dfd=openSync(directory,'r');try{fsyncSync(dfd);}finally{closeSync(dfd);}}
 finally{if(fd!==undefined)closeSync(fd);if(created)unlinkSync(temporary);}
}
