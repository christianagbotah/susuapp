import {lstatSync,mkdirSync,openSync,fstatSync,readFileSync,writeFileSync,fchmodSync,closeSync,fsyncSync,constants} from 'node:fs';
import {join} from 'node:path';
const root='/etc/isusupro-subscription-pilot';
const pattern=/^ISUSUB[A-F0-9]{24}$/;
export function expectedReference(directory=root){
 const d=lstatSync(directory);
 if(!d.isDirectory()||d.isSymbolicLink()||d.uid!==0||(d.mode&0o777)!==0o755)throw Error('Unexpected callback reference directory');
 const fd=openSync(join(directory,'expected-reference'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const f=fstatSync(fd);if(!f.isFile()||f.uid!==0||f.nlink!==1||(f.mode&0o777)!==0o644||f.size!==30)throw Error('Unexpected callback reference slot');const r=readFileSync(fd,'utf8');if(!pattern.test(r))throw Error('Invalid callback reference');return r;}finally{closeSync(fd);}
}
export function publishExpectedReference(reference,directory=root){
 if(process.getuid?.()!==0||!pattern.test(reference))throw Error('Invalid callback reference publication');
 try{mkdirSync(directory,{mode:0o755});
  // Wrapper uses umask 077; publish only this non-secret reference directory.
  const dirfd=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);try{fchmodSync(dirfd,0o755);}finally{closeSync(dirfd);}}catch(e){if(e.code!=='EEXIST')throw e;}
 const d=lstatSync(directory);if(!d.isDirectory()||d.isSymbolicLink()||d.uid!==0||(d.mode&0o777)!==0o755)throw Error('Unexpected callback reference directory');
 let fd;try{fd=openSync(join(directory,'expected-reference'),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o644);}catch(e){if(e.code==='EEXIST'&&expectedReference(directory)===reference)return;throw e;}
 try{fchmodSync(fd,0o644);writeFileSync(fd,reference);fsyncSync(fd);}finally{closeSync(fd);}
 const parent=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(parent);}finally{closeSync(parent);}
 if(expectedReference(directory)!==reference)throw Error('Reference publication failed');
}
