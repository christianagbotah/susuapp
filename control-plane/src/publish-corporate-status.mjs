import {lstatSync} from 'node:fs';
import {corporateStatus} from './corporate-status.mjs';
import {reportQuery} from './report-db.mjs';
import {publishCorporateSnapshot} from './corporate-snapshot.mjs';
const directory='/var/lib/lightworld-product-status';
try{
 if(process.getuid?.()!==0)throw Error('Authorized publisher required');
 const dir=lstatSync(directory);const snapshot=await corporateStatus(reportQuery());
 publishCorporateSnapshot(directory,snapshot,{uid:0,gid:dir.gid});
 console.log('Aggregate product snapshot published. Commercial activation disabled.');
}catch{console.error('Aggregate product snapshot unavailable; previous snapshot is not refreshed.');process.exitCode=1;}
