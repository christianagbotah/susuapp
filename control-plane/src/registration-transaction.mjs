import {managedRegistration} from './register-managed-workspace.mjs';
const initial='46d7888b47b9d337968831935f41c7af9eb32f47';
const upgrade='20c8ccf401f08e5c29edb2d3a7beae40badbb9a3';
const dns='eb8329367c20050dd402bb62ead7449d4798e879';
const reserved='e4dfffa3963f7b13d55195aa2881ec32c014664d';
// Exact source hashes are independently computed from the trusted git objects
// by the operator wrapper, not read from the database being audited.
function literal(s){if(typeof s!=='string'||!/^[a-zA-Z0-9_./-]+$/.test(s))throw Error('Invalid SQL literal');return "'"+s+"'";}
export function registrationTransaction(input,evidence){
 const m=managedRegistration(input);
 if(!Array.isArray(evidence)||evidence.length!==16)throw Error('Exact installed migration provenance required');
 const values=evidence.map((e,i)=>{
  const prefix=String(i+1).padStart(3,'0'),source=i<8?initial:i<14?upgrade:i===14?dns:reserved;
  if(!e||typeof e.path!=='string'||!new RegExp('^control-plane/migrations/'+prefix+'_[a-z_]+\\.sql$').test(e.path)||typeof e.sha256!=='string'||!/^[a-f0-9]{64}$/.test(e.sha256)||e.sourceCommit!==source)throw Error('Invalid migration provenance');
  return '('+[e.path,e.sha256,e.sourceCommit].map(literal).join(',')+')';
 }).join(',');
 const {workspaceId,proposalId,dnsIntentId,allocationId,slug,planId,branches,releaseSha,webPort,apiPort}=m;
 const L=literal;
 return [
  'BEGIN;',
  'SELECT pg_advisory_xact_lock(183741,501);',
  "DO $$ BEGIN IF current_database()<>'isusu_control_plane' OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper) THEN RAISE EXCEPTION 'Authorized control-plane DBA required'; END IF; END $$;",
  'SET LOCAL ROLE isusu_control_owner;',
  'LOCK TABLE public.control_plane_migration_evidence IN SHARE MODE;',
  "DO $$ BEGIN IF NOT (WITH expected(path,sha256,source_commit) AS (VALUES "+values+"), actual AS (SELECT path,sha256,source_commit FROM public.control_plane_migration_evidence), diff AS ((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected)) SELECT (SELECT count(*) FROM actual)=16 AND NOT EXISTS(SELECT 1 FROM diff) AND NOT EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE activation_allowed)) THEN RAISE EXCEPTION 'Installed migration provenance or activation mismatch'; END IF; END $$;",
  "DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_database WHERE datname="+L('isusupro_'+slug.replaceAll('-','_'))+") OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ("+L('isusupro_'+slug.replaceAll('-','_')+'_app')+","+L('isusupro_'+slug.replaceAll('-','_')+'_migration')+")) THEN RAISE EXCEPTION 'Existing tenant database or role requires reconciliation'; END IF; END $$;",
  "DO $$ BEGIN IF public.record_workspace_proposal("+[L(workspaceId),L(proposalId),L(slug),L(planId),branches,"'managed'"].join(',')+")<>"+L(proposalId)+"::uuid THEN RAISE EXCEPTION 'Proposal mismatch'; END IF; IF public.record_dns_intent("+[L(dnsIntentId),L(workspaceId)].join(',')+")<>"+L(dnsIntentId)+"::uuid THEN RAISE EXCEPTION 'DNS intent mismatch'; END IF; IF public.record_workspace_allocation("+[L(allocationId),L(workspaceId),L(releaseSha),webPort,apiPort].join(',')+")<>"+L(allocationId)+"::uuid THEN RAISE EXCEPTION 'Allocation mismatch'; END IF; END $$;",
  "DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.workspace_rehearsal_overview WHERE workspace_request_id="+L(workspaceId)+"::uuid AND release_sha="+L(releaseSha)+" AND rehearsal_status='rehearsal_pending' AND activation_allowed=false) THEN RAISE EXCEPTION 'Unexpected allocation state'; END IF; END $$;",
  'COMMIT;',
  "SELECT json_build_object('workspaceId',"+L(workspaceId)+",'allocationId',"+L(allocationId)+",'hostname',"+L(m.hostname)+",'releaseSha',"+L(releaseSha)+",'state','planned','activation','disabled')::text;"
 ].join('\n')+'\n';
}
