// Untrusted callback evidence only. No provider credentials, payment authority or activation.
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {constants,openSync,closeSync,fstatSync,writeFileSync,fsyncSync,readdirSync,lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {expectedReference} from './subscription-callback-reference.mjs';
const MAX_BODY=16384, MAX_EVENTS=64;
const ref=/^ISUSUB[A-F0-9]{24}$/;
const txn=/^[A-Za-z0-9_-]{1,200}$/;
export function callbackEvidence(body){
 const root=JSON.parse(body.toString('utf8')),d=root?.Data;
 if(!root||!d||!['0000','2001'].includes(root.ResponseCode)||typeof d.ClientReference!=='string'||!ref.test(d.ClientReference)||typeof d.TransactionId!=='string'||!txn.test(d.TransactionId))throw Error('Invalid callback evidence');
 const n=Number(d.Amount),p=Math.round(n*100);
 if(typeof d.Amount!=='number'||!Number.isSafeInteger(p)||p<=0||p>3000000||Math.abs(n*100-p)>1e-7)throw Error('Invalid callback amount');
 // Never persist arbitrary messages, names, phone numbers or original payload.
 return {reference:d.ClientReference,transactionId:d.TransactionId,responseCode:root.ResponseCode,amountP:p,trust:'unverified_callback_hint'};
}
export function onlineCallbackEvidence(body){
 const root=JSON.parse(body.toString('utf8')),d=root?.Data;
 if(!root||!d||!['0000','0005','2001','4000','4070'].includes(root.ResponseCode)||typeof d.ClientReference!=='string'||!/^ISU-SUB-[A-F0-9]{24}$/.test(d.ClientReference)||typeof d.CheckoutId!=='string'||!txn.test(d.CheckoutId))throw Error('Invalid online callback evidence');
 const p=Math.round(Number(d.Amount)*100);if(typeof d.Amount!=='number'||!Number.isSafeInteger(p)||p<=0||p>3000000||Math.abs(d.Amount*100-p)>1e-7)throw Error('Invalid callback amount');
 return {method:'online_checkout',reference:d.ClientReference,checkoutId:d.CheckoutId,responseCode:root.ResponseCode,amountP:p,trust:'unverified_callback_hint'};
}
export function callbackStore(directory){
 const dir=lstatSync(directory);
 if(!dir.isDirectory()||dir.isSymbolicLink()||dir.uid!==process.getuid?.()||(dir.mode&0o077)!==0)throw Error('Unsafe callback evidence directory');
 return evidence=>{
  const digest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
  const path=join(directory,digest+'.json');
  if(readdirSync(directory).filter(x=>/^[a-f0-9]{64}\.json$/.test(x)).length>=MAX_EVENTS){
   try{const old=lstatSync(path);if(old.isFile()&&!old.isSymbolicLink())return;}catch{}
   throw Error('Callback evidence capacity reached');
  }
  let fd;try{fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);}catch(e){if(e.code==='EEXIST')return;throw e;}
  try{const st=fstatSync(fd);if(!st.isFile()||st.nlink!==1)throw Error('Unsafe evidence file');writeFileSync(fd,JSON.stringify({...evidence,receivedAt:new Date().toISOString()})+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  const parent=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY);try{fsyncSync(parent);}finally{closeSync(parent);}
 };
}
export function callbackServer(record,accept=()=>true){
 return createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192},async(req,res)=>{
  const online=req.url==='/api/subscription/online/callback';
  const end=status=>{res.writeHead(status,{'Cache-Control':'no-store','X-iSusuPro-Callback':online?'online-pilot':'direct-pilot','Content-Length':'0'});res.end();};
  if(!online&&req.url!=='/api/subscription/callback')return end(404);
  if(req.method!=='POST')return end(405);
  if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')return end(415);
  let body;try{let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY){end(413);return;}chunks.push(chunk);}body=Buffer.concat(chunks);}catch{return end(400);}
  let evidence;try{evidence=online?onlineCallbackEvidence(body):callbackEvidence(body);}catch{return end(400);}
  try{if(!accept(evidence))return end(404);record(evidence);}catch{return end(503);}
  return end(204);
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const directory=process.env.STATE_DIRECTORY;if(!directory)throw Error('Dedicated state directory required');
 const server=callbackServer(callbackStore(realpathSync(directory)),evidence=>evidence.reference===expectedReference(undefined,evidence.method==='online_checkout'?'online':'direct'));server.maxConnections=16;server.listen(4178,'127.0.0.1');
}
