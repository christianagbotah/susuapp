import {execFileSync} from 'node:child_process';
import {lstatSync} from 'node:fs';
const directory='/etc/isusupro-control-plane/credentials';
const passfile=directory+'/reporter.pgpass';
const queryText='SELECT workspace_request_id,slug,plan_id,hosting,requested_branches,subscription_status,hostname,release_sha,verified_stages,rehearsal_status,activation_allowed FROM workspace_rehearsal_overview ORDER BY created_at DESC,workspace_request_id DESC LIMIT $1::integer';
/** Fixed local database, role, SQL and bounded output; no configurable arbitrary query or password argument. */
export function reportQuery({run=execFileSync,check=checkProtectedSlot}={}){
 return async(sql,args)=>{
  if(sql!==queryText||!Array.isArray(args)||args.length!==1||!Number.isSafeInteger(args[0])||args[0]<1||args[0]>100)throw new Error('Unexpected reporting query');
  check();
  const query=`BEGIN READ ONLY;\nSELECT COALESCE(json_agg(q),'[]'::json)::text FROM (${queryText.replace('$1::integer',String(args[0]))}) q;\nCOMMIT;\n`;
  try{
   const output=run('/usr/bin/psql',['-X','-q','-A','-t','-w','-h','127.0.0.1','-p','5432','-U','isusu_control_reporter','-d','isusu_control_plane','-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8',timeout:15000,maxBuffer:512*1024,env:{PATH:'/usr/bin:/bin',PGPASSFILE:passfile,PGCONNECT_TIMEOUT:'5',PGOPTIONS:'-c default_transaction_read_only=on -c statement_timeout=5000 -c search_path=public,pg_catalog'},stdio:['pipe','pipe','pipe']});
   const rows=JSON.parse(output.trim());if(!Array.isArray(rows))throw new Error('Invalid inventory');return {rows};
  }catch{throw new Error('Private control-plane report connection or query unavailable');}
 };
}
function checkProtectedSlot(){
 try{const dir=lstatSync(directory),file=lstatSync(passfile);if(process.getuid?.()!==0||!dir.isDirectory()||dir.isSymbolicLink()||dir.uid!==0||(dir.mode&0o777)!==0o700||!file.isFile()||file.isSymbolicLink()||file.uid!==0||file.nlink!==1||(file.mode&0o777)!==0o600||file.size<1||file.size>4096)throw Error();}catch{throw new Error('Protected dedicated reporting credential not provisioned');}
}
