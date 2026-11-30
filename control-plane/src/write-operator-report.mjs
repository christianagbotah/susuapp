import {mkdirSync,lstatSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {operatorReport} from './operator-report.mjs';
import {reportQuery} from './report-db.mjs';
try{
 if(process.getuid?.()!==0)throw new Error('Authorized administrator required');
 const html=await operatorReport(reportQuery());
 const directory='/var/lib/isusupro-control-plane-reports';
 try{mkdirSync(directory,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
 const dir=lstatSync(directory);if(!dir.isDirectory()||dir.isSymbolicLink()||dir.uid!==0||(dir.mode&0o777)!==0o700)throw new Error('Private output directory unavailable');
 const path=join(directory,`workspace-report-${new Date().toISOString().replaceAll(':','-')}.html`);
 writeFileSync(path,html,{mode:0o600,flag:'wx'});console.log(`Private report created: ${path}`);
}catch{console.error('Private report unavailable; authorized reporting role and protected credentials required. No data disclosed.');process.exitCode=1;}
