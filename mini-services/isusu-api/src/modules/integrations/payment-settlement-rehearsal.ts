import {createHash,randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma,toGhs} from '../../data/persistence';
import {MAX_AMOUNT_P} from '../../data/money';
import {JournalService} from '../../data/journal.service';

// Internal disposable PostgreSQL rehearsal only. No controller, provider call or production authority.
export function paymentRehearsalAllowed(env:NodeJS.ProcessEnv){
 return env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.NODE_ENV!=='production'&&env.ISUSU_SYNTHETIC_PAYMENT_REHEARSAL==='1'&&env.DATABASE_URL?.startsWith('postgresql://isusu_ci:')===true&&env.DATABASE_URL?.endsWith('@127.0.0.1:5432/isusu_ci?schema=public')===true;
}
function guard(){if(!paymentRehearsalAllowed(process.env))throw Error('Disposable payment rehearsal required');}
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000};
const validAmount=(p:number)=>Number.isSafeInteger(p)&&p>0&&p<=MAX_AMOUNT_P;
export async function prepareSyntheticWalletCollection(userId:string,amountP:number,key:string,provider:'hubtel'|'paystack'){
 guard();
 if(!validAmount(amountP)||!['hubtel','paystack'].includes(provider)||! /^[a-zA-Z0-9_-]{16,128}$/.test(key))throw Error('Invalid collection terms');
 return prisma.$transaction(async tx=>{
  const actor=await tx.user.findUnique({where:{id:userId},select:{id:true,role:true}});
  if(actor?.role!=='customer')throw Error('Customer account required');
  const requestHash=createHash('sha256').update(JSON.stringify(['sandbox','wallet_deposit',userId,provider,amountP])).digest('hex');
  const old=await tx.paymentIntent.findUnique({where:{userId_idempotencyKey:{userId,idempotencyKey:key}}});
  if(old){if(old.requestHash!==requestHash||old.mode!=='sandbox'||old.purpose!=='wallet_deposit'||old.direction!=='collection'||old.provider!==provider||old.amountP!==amountP)throw Error('Collection idempotency conflict');return {id:old.id,reference:old.reference,clientReference:old.clientReference,replayed:true};}
  const wallets=await tx.wallet.findMany({where:{userId,type:'main'},take:2});
  if(wallets.length!==1||wallets[0].status!=='active'||wallets[0].currency!=='GHS')throw Error('Unique active main wallet required');
  const clientReference=randomUUID().replace(/-/g,'').toUpperCase(),reference='ISU-'+clientReference;
  const r=await tx.paymentIntent.create({data:{reference,clientReference,provider,mode:'sandbox',direction:'collection',purpose:'wallet_deposit',userId,requestedByUserId:userId,walletId:wallets[0].id,amountP,feeP:0,totalP:amountP,currency:'GHS',status:'pending',idempotencyKey:key,requestHash}});
  return {id:r.id,reference:r.reference,clientReference:r.clientReference,replayed:false};
 },options);
}
export async function settleSyntheticWalletCollection(intentId:string,eventId:string){
 guard();
 return prisma.$transaction(async tx=>{
  const i=await tx.paymentIntent.findUnique({where:{id:intentId},include:{settlement:true}});
  if(!i||i.mode!=='sandbox'||i.direction!=='collection'||i.purpose!=='wallet_deposit'||!i.walletId||!i.providerReference||!validAmount(i.amountP)||i.feeP!==0||i.totalP!==i.amountP||i.currency!=='GHS')throw Error('Eligible sandbox collection required');
  const e=await tx.paymentProviderEvent.findUnique({where:{id:eventId}});
  if(!e||e.paymentIntentId!==i.id||e.provider!==i.provider||e.clientReference!==i.clientReference||e.providerReference!==i.providerReference||e.statusCheckStatus!=='verified'||!e.processedAt||e.attempts<1||e.providerAmountP!==i.totalP||e.providerCurrency!=='GHS'||!['paid','success','successful','completed'].includes((e.providerStatus??'').toLowerCase())||!(e.signatureStatus==='verified'||(i.provider==='hubtel'&&e.signatureStatus==='not_supported')))throw Error('Matching verified provider evidence required');
  if(i.status==='success'&&i.settlement&&i.settledAt){
   const s=i.settlement;
   if(s.userId!==i.userId||s.walletId!==i.walletId||s.amountP!==i.amountP||s.totalP!==i.totalP||s.feeP!==0)throw Error('Settlement identity mismatch');
   return {id:s.id,txnReference:s.txnReference,journalEntryNo:s.journalEntryNo,replayed:true};
  }
  if(i.status!=='processing'||i.settlement||i.settledAt)throw Error('Collection not eligible for settlement');
  const w=await tx.wallet.findUnique({where:{id:i.walletId}});
  if(!w||w.userId!==i.userId||w.type!=='main'||w.status!=='active'||w.currency!=='GHS'||!Number.isSafeInteger(w.balanceP)||w.balanceP<0||w.balanceP+i.amountP>MAX_AMOUNT_P)throw Error('Wallet balance or ownership invalid');
  const after=w.balanceP+i.amountP;
  const updated=await tx.wallet.updateMany({where:{id:w.id,userId:i.userId,type:'main',status:'active',currency:'GHS',balanceP:w.balanceP},data:{balanceP:after}});
  if(updated.count!==1)throw Error('Wallet changed; retry identical evidence');
  const txnReference='PAYMENT-'+i.reference;
  const journal=await new JournalService().post('Synthetic payment rehearsal','Verified synthetic wallet collection','wallet_deposit:'+i.reference,[{account:'1020 Mobile money settlement float',debit:toGhs(i.totalP),credit:0},{account:'2030 Member Wallet Liability',debit:0,credit:toGhs(i.amountP)}],undefined,tx);
  await tx.txn.create({data:{userId:i.userId,type:'deposit',amountP:i.amountP,currency:'GHS',status:'completed',description:'Verified synthetic wallet collection',reference:txnReference,category:'Wallet',balanceAfterP:after}});
  const s=await tx.paymentSettlement.create({data:{paymentIntentId:i.id,userId:i.userId,walletId:w.id,amountP:i.amountP,feeP:0,totalP:i.totalP,txnReference,journalEntryNo:journal.entryNo}});
  const changed=await tx.paymentIntent.updateMany({where:{id:i.id,status:'processing',settledAt:null},data:{status:'success',settledAt:s.settledAt}});
  if(changed.count!==1)throw Error('Payment intent changed');
  await tx.auditLog.create({data:{actorId:i.userId,actorName:'Synthetic payment rehearsal',actorRole:'customer',action:'payment.synthetic.settlement',entityType:'payment_intent',entityId:i.id,detail:'Isolated synthetic settlement; no provider request or real funds'}});
  return {id:s.id,txnReference:s.txnReference,journalEntryNo:s.journalEntryNo,replayed:false};
 },options);
}
