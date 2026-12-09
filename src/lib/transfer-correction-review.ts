export type TransferCorrectionRow={id:string;originalReceiptId:string;reference:string;senderId:string;recipientId:string;requestId:string;revision:number;amountP:number;sourceHash:string;preparedBy:string;preparationNote:string;status:'pending'|'posted'|'rejected';reviewedBy:string|null;reviewedAt:string|null;reviewNote:string|null;reversalReceiptId:string|null;createdAt:string};
export type TransferCorrectionReport={scope:'internal_transfer_correction_only';authorization:'not_authorized';postingEnabled:boolean;rows:TransferCorrectionRow[]};
const text=(v:unknown,max=500):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function validateTransferCorrections(r:TransferCorrectionReport){
 if(!r||r.scope!=='internal_transfer_correction_only'||r.authorization!=='not_authorized'||typeof r.postingEnabled!=='boolean'||!Array.isArray(r.rows)||r.rows.length>200)throw Error('Unconfirmed correction history');
 const ids=new Set<string>(),requests=new Set<string>(),active=new Set<string>(),mirrors=new Set<string>(),revisions=new Set<string>();
 for(const x of r.rows){
  if(!x||!text(x.id,200)||ids.has(x.id)||!text(x.originalReceiptId,200)||!/^TRF-[A-Za-z0-9-]{1,100}$/.test(x.reference)||!text(x.senderId,200)||!text(x.recipientId,200)||x.senderId===x.recipientId||!text(x.requestId,200)||requests.has(x.requestId)||!Number.isSafeInteger(x.revision)||x.revision<1||revisions.has(x.originalReceiptId+':'+x.revision)||!Number.isSafeInteger(x.amountP)||x.amountP<100||x.amountP>2147483647||!(/^[a-f0-9]{64}$/).test(x.sourceHash)||!text(x.preparedBy,200)||!text(x.preparationNote)||x.preparationNote.trim().length<10||!['pending','posted','rejected'].includes(x.status)||!Number.isFinite(Date.parse(x.createdAt)))throw Error('Invalid correction record');
  if(x.status!=='rejected'){if(active.has(x.originalReceiptId))throw Error('Duplicate active correction');active.add(x.originalReceiptId);}
  if(x.status==='pending'?(x.reviewedBy!==null||x.reviewedAt!==null||x.reviewNote!==null||x.reversalReceiptId!==null):(!text(x.reviewedBy,200)||x.reviewedBy===x.preparedBy||!x.reviewedAt||!Number.isFinite(Date.parse(x.reviewedAt))||Date.parse(x.reviewedAt)<Date.parse(x.createdAt)||!text(x.reviewNote)||x.reviewNote.trim().length<10||(x.status==='posted'?(!text(x.reversalReceiptId,200)||x.reversalReceiptId===x.originalReceiptId||mirrors.has(x.reversalReceiptId)):x.reversalReceiptId!==null)))throw Error('Invalid independent decision');
  if(x.reversalReceiptId)mirrors.add(x.reversalReceiptId);ids.add(x.id);requests.add(x.requestId);revisions.add(x.originalReceiptId+':'+x.revision);
 }
 if(r.rows.some(x=>mirrors.has(x.originalReceiptId)))throw Error('Unsupported correction chain');
 return r;
}
export type TransferCorrectionAction={kind:'prepare';reference:string;requestId:string;note:string}|{kind:'decision';id:string;decision:'post'|'rejected';note:string};
export function confirmTransferCorrection(r:TransferCorrectionReport,a:TransferCorrectionAction,o:{scope:string;authorization:string;record:TransferCorrectionRow}){
 const x=r.rows.find(x=>x.id===o?.record?.id);
 if(!x||o.scope!==r.scope||o.authorization!=='not_authorized'||x.status!==o.record.status||x.requestId!==o.record.requestId||x.sourceHash!==o.record.sourceHash||x.amountP!==o.record.amountP||x.senderId!==o.record.senderId||x.recipientId!==o.record.recipientId||x.reversalReceiptId!==o.record.reversalReceiptId)throw Error('Unconfirmed correction');
 if(a.kind==='prepare'?(x.reference!==a.reference||x.requestId!==a.requestId||x.preparationNote!==a.note):(x.id!==a.id||x.status!==(a.decision==='post'?'posted':'rejected')||x.reviewNote!==a.note))throw Error('Recorded correction differs');
 return x;
}
