import {createHash} from 'node:crypto';
import {draftAccrual} from './draft-accrual';
import {verifyRunSnapshot} from './verify-run-snapshot';
import {PayrollSnapshot} from './draft-payslip';
import {accountCatalog,catalogVersion} from '../journal/account-catalog';
import {MAX_P} from '../wallets/individual-savings';
import {completedPeriod} from '../journal/period-close';
import {syntheticDirectJournalAllowed} from '../journal/manual-posting-policy';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export const currentCatalogEvidence=()=>{const json=JSON.stringify({version:catalogVersion,accounts:accountCatalog});return {json,hash:digest(json)};};
export type AccrualRun={id:string;period:string;status:string;policyId:string;snapshotJson:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
export type ReviewedCatalog={id:string;version:string;status:string;snapshotJson:string;snapshotHash:string;preparedBy:string;reviewedBy:string|null;reviewedAt:Date|null;reviewNote:string|null};
export function syntheticPayrollAccrualAllowed(env:Record<string,string|undefined>){
 return env.ISUSU_SYNTHETIC_PAYROLL_POSTING==='1'&&syntheticDirectJournalAllowed(env);
}
export function buildAccrualPosting(run:AccrualRun,catalog:ReviewedCatalog,now=new Date()){
 const validReview=(prepared:string,reviewed:string|null,at:Date|null,note:string|null)=>
  typeof prepared==='string'&&!!prepared.trim()&&typeof reviewed==='string'&&!!reviewed.trim()&&prepared!==reviewed&&
  at instanceof Date&&Number.isFinite(+at)&&at<=now&&typeof note==='string'&&note.trim().length>=5&&note.length<=500;
 if(!(now instanceof Date)||!Number.isFinite(+now)||!run.id||!catalog.id)throw Error('Invalid accrual identity');
 if(!validReview(run.preparedBy,run.reviewedBy,run.reviewedAt,run.reviewNote)||!validReview(catalog.preparedBy,catalog.reviewedBy,catalog.reviewedAt,catalog.reviewNote))throw Error('Independent review evidence required');
 if(run.status!=='reviewed'||!run.reviewedBy||run.preparedBy===run.reviewedBy||!run.reviewedAt||!run.reviewNote?.trim())throw Error('Independent payroll review required');
 const current=currentCatalogEvidence();if(catalog.status!=='reviewed'||catalog.version!==catalogVersion||catalog.snapshotJson!==current.json||catalog.snapshotHash!==current.hash||!catalog.reviewedBy||catalog.preparedBy===catalog.reviewedBy||!catalog.reviewedAt||!catalog.reviewNote?.trim())throw Error('Reviewed current chart required');
 const {start,cutoff}=completedPeriod(run.period,now);
 const postingDate=new Date(+cutoff-1);
 const snapshot=JSON.parse(run.snapshotJson) as PayrollSnapshot;const verified=verifyRunSnapshot(snapshot,run);if(verified.missingIdentityCount!==0)throw Error('Incomplete statutory identities');const p=draftAccrual(snapshot,run);
 if(p.debitP<=0||p.debitP>MAX_P||p.lines.length<2||p.lines.length>100)throw Error('Unsupported accrual amount or line count');
 const lines=p.lines.map(l=>{const a=accountCatalog.find(a=>a.code===l.candidateAccount.code);if(!a||a.normalSide!==l.side||!Number.isSafeInteger(l.amountP)||l.amountP<=0||l.amountP>MAX_P)throw Error('Invalid payroll mapping');const scheme='schemeReference' in l?String(l.schemeReference??''):'';if(scheme.length>100)throw Error('Scheme reference too long');return {account:a.code+' '+a.name,side:l.side,amountP:l.amountP,memo:scheme?'Scheme '+scheme:'Payroll '+run.period};});
 const snapshotHash=digest(JSON.stringify(['payroll-accrual-v1',run.id,run.period,run.policyId,digest(run.snapshotJson),run.preparedBy,run.reviewedBy,run.reviewedAt.toISOString(),run.reviewNote,catalog.id,catalog.snapshotHash,catalog.preparedBy,catalog.reviewedBy,catalog.reviewedAt.toISOString(),catalog.reviewNote,lines]));
 return {start,postingDate,snapshotHash,totalP:p.debitP,lines};
}
