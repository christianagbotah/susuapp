/** Match original contribution identity, period and double-entry evidence. */
export function collectionPeriod(date:Date,frequency:string):string{
 const d=new Date(date.getTime());if(!Number.isFinite(d.getTime()))throw new RangeError('Invalid collection timestamp');if(frequency==='weekly')d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));else if(frequency!=='daily')throw new RangeError('Unsupported collection frequency');return d.toISOString().slice(0,10);
}
type Receipt={groupId:string;memberId:string;round:number;amountP:number;date:Date;status:string;periodKey:string|null;requestId:string|null;transactionRef:string|null;journalEntryNo:string|null};
type Transaction={reference:string;userId:string;type:string;status:string;currency:string;amountP:number;date:Date};
type Journal={entryNo:string;source:string|null;postedByUserId:string|null;lines:{account:string;debitP:number;creditP:number}[]};
export function verifiedCollection(r:Receipt,t:Transaction|undefined,j:Journal|undefined,frequency:string){
 if(!t||!j||!r.requestId||!r.periodKey||!r.transactionRef||!r.journalEntryNo||r.status!=='paid'||!Number.isSafeInteger(r.amountP)||r.amountP<=0)return false;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(r.requestId)||r.transactionRef!==`SUSU-${r.groupId}-${r.memberId}-${r.requestId}`||t.reference!==r.transactionRef||j.entryNo!==r.journalEntryNo)return false;
 try{if(collectionPeriod(r.date,frequency)!==r.periodKey||collectionPeriod(t.date,frequency)!==r.periodKey)return false;}catch{return false;}
 return t.userId===r.memberId&&t.type==='susu_contribution'&&t.status==='completed'&&t.currency==='GHS'&&t.amountP===r.amountP&&j.source==='susu_contribution'&&j.postedByUserId===r.memberId&&j.lines.length===2&&j.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.debitP===r.amountP&&l.creditP===0)&&j.lines.some(l=>l.account==='2010 Member Savings Deposits (Susu)'&&l.creditP===r.amountP&&l.debitP===0);
}
