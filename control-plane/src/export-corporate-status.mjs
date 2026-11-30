import {corporateStatus} from './corporate-status.mjs';
import {reportQuery} from './report-db.mjs';
try { if(process.getuid?.()!==0)throw Error('Authorized operator required'); console.log(JSON.stringify(await corporateStatus(reportQuery()))); } catch { console.error('Product status unavailable'); process.exitCode=1; }
