import {reconcileSources,type Evidence} from '../journal/source-reconciliation';
type Receipt=Omit<Evidence['repayments'][number],'loan'>&{loanId:string;requestId:string};
export function verifyRepaymentPostings(loanId:string,applicantId:string,receipts:Receipt[],journals:Evidence['journals'],transactions:Evidence['transactions'],reversalCount:number){
 if(!loanId||!applicantId||receipts.length>5000||reversalCount!==0||receipts.some(r=>r.loanId!==loanId||!r.requestId||r.reference!=='REPAY-'+loanId+'-'+r.requestId))throw Error('Invalid or reversed repayment posting evidence');
 const r=reconcileSources({savings:[],transfers:[],cash:[],repayments:receipts.map(r=>({...r,loan:{applicantId}})),journals,transactions});
 if(r.issueCount!==0||r.counts.repayments.matched!==receipts.length)throw Error('Repayment posting evidence mismatch');
 return true;
}
