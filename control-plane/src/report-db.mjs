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

const readinessSql=`BEGIN READ ONLY;
SELECT json_build_object(
 'dedicatedIdentity',current_database()='isusu_control_plane' AND current_user='isusu_control_reporter',
 'restrictedRole',EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)),
 'noCreation',NOT (has_database_privilege(current_user,current_database(),'CREATE') OR has_schema_privilege(current_user,'public','CREATE')),
 'reportViewReadable',COALESCE(has_table_privilege(current_user,to_regclass('public.workspace_rehearsal_overview'),'SELECT'),false),
 'noPrivateTableAccess',NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND (c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES') OR (c.relname<>'workspace_rehearsal_overview' AND (has_table_privilege(current_user,c.oid,'SELECT') OR has_any_column_privilege(current_user,c.oid,'SELECT'))))),
 'noProductFunctionExecution',NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.prorettype<>'trigger'::regtype OR p.prosecdef) AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e') AND has_function_privilege(current_user,p.oid,'EXECUTE')),
 'subscriptionCheckout',to_regclass('public.subscription_checkout_attempt') IS NOT NULL AND to_regclass('public.subscription_alert_claim') IS NOT NULL,
 'otp',to_regclass('public.subscription_otp_challenge') IS NOT NULL,
 'collectionApproval',to_regclass('public.subscription_collection_approval') IS NOT NULL AND to_regclass('public.subscription_collection_claim') IS NOT NULL,
 'subscriberAccess',to_regclass('public.subscriber_account') IS NOT NULL AND to_regclass('public.subscriber_invitation') IS NOT NULL AND to_regclass('public.subscriber_session') IS NOT NULL,
 'renewal',to_regclass('public.subscription_renewal_notice') IS NOT NULL,
 'subscriberQueue',to_regclass('public.subscriber_checkout_request') IS NOT NULL
 )::text;
COMMIT;`;
const boundaries=['dedicatedIdentity','restrictedRole','noCreation','reportViewReadable','noPrivateTableAccess','noProductFunctionExecution'];
const features=['subscriptionCheckout','otp','collectionApproval','subscriberAccess','renewal','subscriberQueue'];
/** Fixed metadata-only commissioning probe. No arbitrary SQL, customer rows, secrets, migration hashes or write access. */
export function controlPlaneReadiness({run=execFileSync,check=checkProtectedSlot}={}){
 check();
 try{
  const output=run('/usr/bin/psql',['-X','-q','-A','-t','-w','-h','127.0.0.1','-p','5432','-U','isusu_control_reporter','-d','isusu_control_plane','-v','ON_ERROR_STOP=1'],{input:readinessSql,encoding:'utf8',timeout:15000,maxBuffer:16384,env:{PATH:'/usr/bin:/bin',PGPASSFILE:passfile,PGCONNECT_TIMEOUT:'5',PGOPTIONS:'-c default_transaction_read_only=on -c statement_timeout=5000 -c search_path=public,pg_catalog'},stdio:['pipe','pipe','pipe']});
  const observed=JSON.parse(output.trim()),keys=[...boundaries,...features];
  if(!observed||Array.isArray(observed)||Object.keys(observed).length!==keys.length||keys.some(k=>typeof observed[k]!=='boolean'))throw Error();
  const boundary=Object.fromEntries(boundaries.map(k=>[k,observed[k]])),schemaPresence=Object.fromEntries(features.map(k=>[k,observed[k]]));
  return {scope:'read_only_control_plane_metadata',boundary,schemaPresence,state:boundaries.some(k=>!observed[k])?'privilege_review_required':features.some(k=>!observed[k])?'schema_upgrade_required':'metadata_present_requires_acceptance',migrationHashesVerified:false,activation:'disabled'};
 }catch{throw Error('Private control-plane metadata probe unavailable');}
}
