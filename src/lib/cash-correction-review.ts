export type CashCorrectionRow={id:string;collectionId:string;reference:string;branch:string;customerId:string;amountP:number;sourceHash:string;requestId:string;revision:number;preparedBy:string;preparationNote:string;status:'pending'|'posted'|'rejected';reviewedBy:string|null;reviewedAt:string|null;reviewNote:string|null;journalEntryNo:string|null;transactionRef:string|null;balanceBeforeP:number|null;balanceAfterP:number|null;createdAt:string};
export type CashCorrectionReport={scope:'cash_collection_correction_only';authorization:'not_authorized';physicalCustody:'not_verified';postingEnabled:boolean;rows:CashCorrectionRow[]};
const text=(v:unknown,max=500):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const minor=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
export function validateCashCorrections(r:CashCorrectionReport,branch?:string){
 if(!r||r.scope!=='cash_collection_correction_only'||r.authorization!=='not_authorized'||r.physicalCustody!=='not_verified'||typeof r.postingEnabled!=='boolean'||!Array.isArray(r.rows)||r.rows.length>200)throw Error('Unconfirmed correction history');
 const ids=new Set<string>(),requests=new Set<string>(),active=new Set<string>(),journals=new Set<string>(),revisions=new Set<string>();
 for(const x of r.rows){
 if(!x||!text(x.id,200)||ids.has(x.id)||!text(x.collectionId,200)||!/^COL-[A-Za-z0-9-]{1,100}$/.test(x.reference)||!text(x.branch,200)||branch!==undefined&&x.branch!==branch||!text(x.customerId,200)||!text(x.requestId,200)||requests.has(x.requestId)||!Number.isSafeInteger(x.revision)||x.revision<1||revisions.has(x.collectionId+':'+x.revision)||!minor(x.amountP)||x.amountP===0||!(/^[a-f0-9]{64}$/).test(x.sourceHash)||!text(x.preparedBy,200)||!text(x.preparationNote)||x.preparationNote.trim().length<10||!['pending','posted','rejected'].includes(x.status)||!Number.isFinite(Date.parse(x.createdAt)))throw Error('Invalid correction record');
 if(x.status!=='rejected'){if(active.has(x.collectionId))throw Error('Duplicate active correction');active.add(x.collectionId);}
 if(x.status==='pending'?(x.reviewedBy!==null||x.reviewedAt!==null||x.reviewNote!==null):(!text(x.reviewedBy,200)||x.reviewedBy===x.preparedBy||!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||!text(x.reviewNote)||x.reviewNote.trim().length<10))throw Error('Invalid independent review');
 if(x.status==='posted'){if(!x.journalEntryNo||!/^JV-R-JV-[A-Za-z0-9-]+$/.test(x.journalEntryNo)||journals.has(x.journalEntryNo)||x.transactionRef!=='COR-'+x.reference||!minor(x.balanceBeforeP)||!minor(x.balanceAfterP)||x.balanceBeforeP-x.balanceAfterP!==x.amountP)throw Error('Invalid correction posting');journals.add(x.journalEntryNo);}
 else if(x.journalEntryNo!==null||x.transactionRef!==null||x.balanceBeforeP!==null||x.balanceAfterP!==null)throw Error('Unexpected posting');
 ids.add(x.id);requests.add(x.requestId);revisions.add(x.collectionId+':'+x.revision);
 }
 return r;
}
export type CashCorrectionAction={kind:'prepare';reference:string;requestId:string;note:string}|{kind:'decision';id:string;decision:'post_synthetic'|'rejected';note:string};
export function confirmCashCorrection(r:CashCorrectionReport,a:CashCorrectionAction,o:{scope:string;authorization:string;physicalCustody:string;record:CashCorrectionRow}){
 const x=r.rows.find(x=>x.id===o?.record?.id);
 if(!x||o.scope!==r.scope||o.authorization!=='not_authorized'||o.physicalCustody!=='not_verified'||Object.entries(x).some(([k,v])=>o.record[k as keyof CashCorrectionRow]!==v))throw Error('Unconfirmed correction');
 if(a.kind==='prepare'?(x.reference!==a.reference||x.requestId!==a.requestId||x.preparationNote!==a.note):(x.id!==a.id||x.status!==(a.decision==='post_synthetic'?'posted':'rejected')||x.reviewNote!==a.note))throw Error('Recorded terms differ');
 return x;
}
