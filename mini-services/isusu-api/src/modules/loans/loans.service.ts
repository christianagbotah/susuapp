import {createHash} from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {Prisma,type LoanProduct} from '@prisma/client';
import { prisma, toP, toGhs, type Tx } from '../../data/persistence';
import { DataStoreService } from '../../data/data-store.service';
import { JournalService } from '../../data/journal.service';
import { AuditService } from '../../data/audit.service';
import {affordabilityPreview,type AffordabilityInputs} from './affordability';
import {portfolioMonitor} from './portfolio-monitor';
import {readVerifiedRepaymentHistory,type HistoryLoan} from './repayment-history-store';
import {syntheticDirectJournalAllowed} from '../journal/manual-posting-policy';
import {repaymentCorrectionSource} from './repayment-correction';
import {resolutionSource,resolutionTerms,type ResolutionKind} from './loan-resolution';
import {portfolioPostingProofs,disbursementAuditReference,type PostingLoan} from './portfolio-posting-evidence';
import type {Evidence} from '../journal/source-reconciliation';
import {impairmentScenario} from './impairment-scenario';
import {reconcileRepaymentEvidence} from './repayment-evidence';
import {verifyRepaymentPostings} from './repayment-posting-evidence';
import { loanSchedule } from './loan-schedule';
import { quoteLoan, dueDate, LoanQuote, TermUnit, allocatePayment } from './loan-quote';
import { PipelineApplication, PipelineAppraisal, JwtPayload, JournalLineDto } from '../../data/types';

const STAGE_ORDER = ['new', 'documents_pending', 'field_visit', 'appraisal', 'recommended'] as const;

const MEMBER_WALLET = '2030 Member Wallet Liability';
const LOAN_PORTFOLIO = '1040 Loan Portfolio';
const FEE_INCOME = '4020 Loan Interest & Fee Income';

@Injectable()
export class LoansService {
  constructor(
    private readonly store: DataStoreService,
    private readonly journal: JournalService,
    private readonly audit: AuditService,
  ) {}

  async listFor(user: Pick<JwtPayload, 'sub' | 'role'>) {
    if (user.role === 'admin' || user.role === 'accountant' || user.role === 'compliance_officer') {
      return this.store.listLoans();
    }
    return this.store.listLoansFor(user.sub);
  }

  async portfolioMonitoring(){
    return prisma.$transaction(async tx=>{
      const asOf=new Date(),loans=await tx.loan.findMany({where:{status:{in:['active','defaulted']}},select:{id:true,applicantId:true,status:true,quoteJson:true,disbursedAt:true,amountP:true,term:true,termUnit:true,remainingBalanceP:true,totalPaidP:true},take:501});
      if(loans.length>500)throw new BadRequestException('Portfolio exceeds supported report size');
      const receipts=await tx.loanRepayment.findMany({where:{loanId:{in:loans.map(l=>l.id)}},take:5001,select:{id:true,loanId:true,requestId:true,reference:true,journalEntryNo:true,amountP:true,principalP:true,interestP:true,remainingP:true,balanceAfterP:true,createdAt:true}});
      if(receipts.length>5000)throw new BadRequestException('Portfolio receipt evidence exceeds supported size');
      const grouped=new Map<string,typeof receipts>();for(const r of receipts){const list=grouped.get(r.loanId)??[];list.push(r);grouped.set(r.loanId,list);}const rows=loans.map(l=>({...l,repayments:grouped.get(l.id)??[]}));
      const effective=await this.loadEffectivePostingProofs(tx,rows,asOf);
      return portfolioMonitor(effective.rows,asOf,effective.proofs);
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:15000});
  }

  private async loadPostingProofs(tx:Tx,rows:PostingLoan[],asOf:Date,verifiedReversals=new Set<string>()){
      const audits=await tx.auditLog.findMany({where:{action:'loan.disburse',entityType:'loan',entityId:{in:rows.map(l=>l.id)}},take:1001,select:{id:true,entityId:true,actorId:true,actorRole:true,detail:true,createdAt:true}});
      if(audits.length>1000)throw new BadRequestException('Portfolio disbursement evidence limit exceeded');
      const refs=[...new Set([...rows.map(l=>'LOAN-'+l.id),...rows.flatMap(l=>l.repayments.map(r=>r.reference))])];
      const jrefs=[...new Set([...audits.map(disbursementAuditReference).filter((r):r is string=>!!r),...rows.flatMap(l=>l.repayments.map(r=>r.journalEntryNo).filter((r):r is string=>!!r))])];
      const journals:Evidence['journals']=[],transactions:Evidence['transactions']=[],reversed=new Set<string>();
      for(let i=0;i<refs.length;i+=200)transactions.push(...await tx.txn.findMany({where:{reference:{in:refs.slice(i,i+200)}},select:{reference:true,userId:true,type:true,amountP:true,currency:true,status:true,balanceAfterP:true}}));
      for(let i=0;i<jrefs.length;i+=200){const chunk=jrefs.slice(i,i+200);journals.push(...await tx.journalEntry.findMany({where:{entryNo:{in:chunk}},select:{entryNo:true,source:true,postedByUserId:true,lines:{take:4,select:{account:true,debitP:true,creditP:true}}}}));const reversals=await tx.journalEntry.groupBy({by:['source'],where:{source:{in:chunk.map(r=>'reversal:'+r)}}});for(const r of reversals)if(r.source)reversed.add(r.source.slice('reversal:'.length));}
      for(const ref of verifiedReversals)reversed.delete(ref);
      return portfolioPostingProofs(rows,audits,journals,transactions,reversed,asOf);
  }
  private async loadEffectivePostingProofs<T extends HistoryLoan&PostingLoan>(tx:Tx,rows:T[],asOf:Date){
    const links=await tx.loanRepaymentReversal.findMany({where:{loanId:{in:rows.map(l=>l.id)}},take:5001});
    if(links.length>5000)throw new BadRequestException('Portfolio reversal evidence limit exceeded');
    const verified=new Set<string>(),invalid=new Set<string>(),hashes=new Map<string,string>(),effective:T[]=[];
    for(const l of rows){const own=links.filter(c=>c.loanId===l.id);
      if(!own.length){effective.push(l);continue;}
      try{const h=await readVerifiedRepaymentHistory(tx,l,asOf,own);for(const ref of h.verifiedOriginalJournals)verified.add(ref);hashes.set(l.id,h.correctionHash);effective.push({...l,repayments:h.receipts});}
      catch{invalid.add(l.id);effective.push(l);}
    }
    const proofs=await this.loadPostingProofs(tx,rows,asOf,verified);
    for(const id of invalid)proofs.set(id,{status:'REPAYMENT_POSTING_UNVERIFIED'});
    for(const [id,h] of hashes){const p=proofs.get(id);if(p?.status==='matched')proofs.set(id,{status:'matched',hash:createHash('sha256').update(JSON.stringify([p.hash,h])).digest('hex')});}
    return {rows:effective,proofs};
  }
  private async loanResolutionSource(tx:Tx,loanId:string){
    const l=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{take:5001}}});
    if(!l)throw new NotFoundException('Loan not found');
    if(l.repayments.length>5000||!['active','defaulted'].includes(l.status))throw new BadRequestException('Outstanding reconciled loan required');
    const now=new Date(),effective=await this.loadEffectivePostingProofs(tx,[l],now);
    try{return resolutionSource(effective.rows[0],effective.proofs.get(l.id),now);catch{throw new BadRequestException('Complete current contract and posting evidence required');}
  }
  async loanResolutionReviews(loanId:string){
    return this.creditTransaction(async tx=>{
      const l=await tx.loan.findUnique({where:{id:loanId},select:{status:true}});
      if(!l)throw new NotFoundException('Loan not found');
      const rows=await tx.loanResolutionReview.findMany({where:{loanId},orderBy:{revision:'desc'},take:101});
      if(rows.length>100)throw new ConflictException('Resolution history exceeds supported limit');
      let source:Awaited<ReturnType<LoansService['loanResolutionSource']>>|null=null;
      try{source=await this.loanResolutionSource(tx,loanId);}catch(e){if(!(e instanceof BadRequestException))throw e;}
      return {scope:'loan_resolution_review_only',authorization:'not_authorized',loanId,loanStatus:l.status,source:source?{sourceHash:source.sourceHash,principalP:source.principalP,interestP:source.interestP,daysPastDue:source.daysPastDue,writeOffEligible:source.writeOffEligible}:null,rows:rows.map(({preparedBy,reviewedBy,quoteHash,postingHash,totalPaidP,...r})=>({...r,sourceCurrent:!!source&&(()=>{try{return Object.entries(resolutionTerms(source,r.kind as ResolutionKind,r.recoveryP)).every(([k,v])=>(Object.assign({},r,{preparedBy,reviewedBy,quoteHash,postingHash,totalPaidP}) as Record<string,unknown>)[k]===v);}catch{return false;}})(),independentReview:!!reviewedBy&&reviewedBy!==preparedBy}))};
    });
  }
  async prepareLoanResolution(loanId:string,u:JwtPayload,dto:{requestId:string;kind:ResolutionKind;recoveryP:number;sourceHash:string;note:string}){
    const note=dto.note.trim();if(note.length<10)throw new BadRequestException('Substantive rationale required');
    return this.creditTransaction(async tx=>{
      if((await tx.user.findUnique({where:{id:u.sub},select:{role:true}}))?.role!=='admin')throw new ForbiddenException('Administrator required');
      const old=await tx.loanResolutionReview.findUnique({where:{requestId:dto.requestId}});
      if(old){if(old.loanId!==loanId||old.preparedBy!==u.sub||old.kind!==dto.kind||old.recoveryP!==dto.recoveryP||old.sourceHash!==dto.sourceHash||old.preparationNote!==note)throw new ConflictException('Request ID used with different terms');return {id:old.id,status:old.status,replayed:true,authorization:'not_authorized'};}
      const source=await this.loanResolutionSource(tx,loanId);
      if(source.sourceHash!==dto.sourceHash)throw new ConflictException('Loan evidence changed; refresh before preparing');
      const latest=await tx.loanResolutionReview.findFirst({where:{loanId},orderBy:{revision:'desc'}});
      if(latest&&(latest.status==='pending'||latest.status==='reviewed'&&latest.sourceHash===source.sourceHash))throw new ConflictException('Resolve the existing proposal or wait for changed source evidence');
      let terms:ReturnType<typeof resolutionTerms>;try{terms=resolutionTerms(source,dto.kind,dto.recoveryP);}catch{throw new BadRequestException('Ineligible write-off or negotiated recovery terms');}
      const row=await tx.loanResolutionReview.create({data:{loanId,requestId:dto.requestId,revision:(latest?.revision??0)+1,preparedBy:u.sub,preparationNote:note,...terms}});
      await this.creditAudit(tx,u,'loan.resolution.prepare',row.id,{loanId,kind:row.kind,sourceHash:row.sourceHash,authorization:'not_authorized'},'loan_resolution_review');
      return {id:row.id,status:row.status,replayed:false,authorization:'not_authorized'};
    });
  }
  async decideLoanResolution(loanId:string,id:string,u:JwtPayload,dto:{decision:'reviewed'|'rejected';note:string}){
    const note=dto.note.trim();if(note.length<10)throw new BadRequestException('Substantive review note required');
    return this.creditTransaction(async tx=>{
      if((await tx.user.findUnique({where:{id:u.sub},select:{role:true}}))?.role!=='accountant')throw new ForbiddenException('Accountant required');
      const r=await tx.loanResolutionReview.findUnique({where:{id}});
      if(!r||r.loanId!==loanId)throw new NotFoundException('Resolution review not found');
      if(r.preparedBy===u.sub)throw new ForbiddenException('Independent review required');
      if(r.status!=='pending'){if(r.status===dto.decision&&r.reviewedBy===u.sub&&r.reviewNote===note)return {id,status:r.status,replayed:true,authorization:'not_authorized'};throw new ConflictException('Resolution already decided');}
      if(dto.decision==='reviewed'){
        try{const source=await this.loanResolutionSource(tx,loanId),terms=resolutionTerms(source,r.kind as ResolutionKind,r.recoveryP);if(Object.entries(terms).some(([key,value])=>r[key as keyof typeof r]!==value))throw Error('Source changed');}catch{throw new ConflictException('Resolution evidence changed; reject and prepare again');}
      }
      const changed=await tx.loanResolutionReview.updateMany({where:{id,status:'pending'},data:{status:dto.decision,reviewedBy:u.sub,reviewedAt:new Date(),reviewNote:note}});if(changed.count!==1)throw new ConflictException('Review changed');
      await this.creditAudit(tx,u,'loan.resolution.'+dto.decision,id,{loanId,authorization:'not_authorized'},'loan_resolution_review');
      return {id,status:dto.decision,replayed:false,authorization:'not_authorized'};
    });
  }
  private async repaymentCorrectionEvidence(tx:Tx,loanId:string){
    const l=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{take:5001}}});
    if(!l)throw new NotFoundException('Loan not found');
    if(l.repayments.length>5000)throw new BadRequestException('Receipt evidence exceeds limit');
    const now=new Date(),effective=await this.loadEffectivePostingProofs(tx,[l],now);
    try{return repaymentCorrectionSource(effective.rows[0],effective.proofs.get(l.id),now);catch{throw new BadRequestException('Complete current repayment evidence required');}
  }
  async repaymentCorrectionReviews(loanId:string){
    return this.creditTransaction(async tx=>{
      if(!await tx.loan.findUnique({where:{id:loanId},select:{id:true}}))throw new NotFoundException('Loan not found');
      const rows=await tx.loanRepaymentCorrectionReview.findMany({where:{loanId},orderBy:{revision:'desc'},take:101});
      if(rows.length>100)throw new ConflictException('Review history exceeds limit');
      let source:Awaited<ReturnType<LoansService['repaymentCorrectionEvidence']>>|null=null;
      try{source=await this.repaymentCorrectionEvidence(tx,loanId);}catch(e){if(!(e instanceof BadRequestException))throw e;}
      const postings=await tx.loanRepaymentReversal.findMany({where:{loanId},take:101});if(postings.length>100)throw new ConflictException('Posting history exceeds limit');return {scope:'repayment_correction_review_only',authorization:'not_authorized',postingEnabled:syntheticDirectJournalAllowed(process.env),loanId,source,rows:rows.map(r=>({...r,sourceCurrent:!!source&&Object.entries(source).every(([k,v])=>r[k as keyof typeof r]===v),posting:postings.find(p=>p.reviewId===r.id)??null}))};
    });
  }
  async prepareRepaymentCorrection(loanId:string,u:JwtPayload,dto:{requestId:string;sourceHash:string;receiptId:string;note:string}){
    const note=dto.note.trim();if(note.length<10)throw new BadRequestException('Substantive rationale required');
    return this.creditTransaction(async tx=>{
      if((await tx.user.findUnique({where:{id:u.sub},select:{role:true}}))?.role!=='admin')throw new ForbiddenException('Administrator required');
      const prior=await tx.loanRepaymentCorrectionReview.findUnique({where:{requestId:dto.requestId}});
      if(prior){if(prior.loanId!==loanId||prior.preparedBy!==u.sub||prior.receiptId!==dto.receiptId||prior.sourceHash!==dto.sourceHash||prior.preparationNote!==note)throw new ConflictException('Request ID used with different terms');return {id:prior.id,status:prior.status,replayed:true,authorization:'not_authorized'};}
      const source=await this.repaymentCorrectionEvidence(tx,loanId);
      if(source.sourceHash!==dto.sourceHash||source.receiptId!==dto.receiptId)throw new ConflictException('Latest receipt changed; refresh');
      const latest=await tx.loanRepaymentCorrectionReview.findFirst({where:{loanId},orderBy:{revision:'desc'}});
      if(latest&&(latest.status==='pending'||latest.status==='reviewed'&&latest.sourceHash===source.sourceHash))throw new ConflictException('Prior proposal must be resolved or source changed');
      const row=await tx.loanRepaymentCorrectionReview.create({data:{loanId,...source,requestId:dto.requestId,revision:(latest?.revision??0)+1,preparedBy:u.sub,preparationNote:note}});
      await this.creditAudit(tx,u,'loan.repayment_correction.prepare',row.id,{loanId,receiptId:row.receiptId,sourceHash:row.sourceHash,authorization:'not_authorized'},'loan_repayment_correction_review');
      return {id:row.id,status:row.status,replayed:false,authorization:'not_authorized'};
    });
  }
  async decideRepaymentCorrection(loanId:string,id:string,u:JwtPayload,dto:{decision:'reviewed'|'rejected';note:string}){
    const note=dto.note.trim();if(note.length<10)throw new BadRequestException('Substantive review required');
    return this.creditTransaction(async tx=>{
      if((await tx.user.findUnique({where:{id:u.sub},select:{role:true}}))?.role!=='accountant')throw new ForbiddenException('Accountant required');
      const r=await tx.loanRepaymentCorrectionReview.findUnique({where:{id}});
      if(!r||r.loanId!==loanId)throw new NotFoundException('Review not found');
      if(r.preparedBy===u.sub)throw new ForbiddenException('Independent review required');
      if(r.status!=='pending'){if(r.status===dto.decision&&r.reviewedBy===u.sub&&r.reviewNote===note)return {id,status:r.status,replayed:true,authorization:'not_authorized'};throw new ConflictException('Review already resolved');}
      if(dto.decision==='reviewed'){try{const source=await this.repaymentCorrectionEvidence(tx,loanId);if(Object.entries(source).some(([k,v])=>r[k as keyof typeof r]!==v))throw Error('Changed');}catch{throw new ConflictException('Repayment source changed; reject and prepare again');}}
      const changed=await tx.loanRepaymentCorrectionReview.updateMany({where:{id,status:'pending'},data:{status:dto.decision,reviewedBy:u.sub,reviewedAt:new Date(),reviewNote:note}});if(changed.count!==1)throw new ConflictException('Review changed');
      await this.creditAudit(tx,u,'loan.repayment_correction.'+dto.decision,id,{loanId,authorization:'not_authorized'},'loan_repayment_correction_review');
      return {id,status:dto.decision,replayed:false,authorization:'not_authorized'};
    });
  }
  async postRepaymentCorrection(loanId:string,id:string,u:JwtPayload){
    if(!syntheticDirectJournalAllowed(process.env))throw new ForbiddenException('Repayment reversal posting requires commercial accounting acceptance; disposable QA only');
    return this.creditTransaction(async tx=>{
      const actor=await tx.user.findUnique({where:{id:u.sub},select:{role:true,name:true}});if(actor?.role!=='accountant')throw new ForbiddenException('Accountant required');
      const r=await tx.loanRepaymentCorrectionReview.findUnique({where:{id}});if(!r||r.loanId!==loanId)throw new NotFoundException('Review not found');
      if(r.status!=='reviewed'||r.reviewedBy!==u.sub||r.preparedBy===u.sub)throw new ForbiddenException('Original independent reviewing accountant required');
      const loan=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{take:5001}}});if(!loan)throw new NotFoundException('Loan not found');
      const existing=await tx.loanRepaymentReversal.findUnique({where:{reviewId:id}});
      if(existing){await readVerifiedRepaymentHistory(tx,loan,new Date());return {posting:existing,replayed:true,authorization:'not_authorized'};}
      const source=await this.repaymentCorrectionEvidence(tx,loanId);
      if(Object.entries(source).some(([k,v])=>r[k as keyof typeof r]!==v))throw new ConflictException('Review source changed; refresh');
      const original=loan.repayments.find(p=>p.id===r.receiptId);if(!original)throw new ConflictException('Original receipt missing');
      const member=await tx.user.findUnique({where:{id:loan.applicantId},select:{role:true}});if(member?.role!=='customer')throw new ConflictException('Current original customer required');
      const wallets=await tx.wallet.findMany({where:{userId:loan.applicantId,type:'main'},take:2});if(wallets.length!==1||wallets[0].currency!=='GHS'||wallets[0].status!=='active')throw new ConflictException('Active owned main wallet required');
      const w=wallets[0],after=w.balanceP+r.amountP;if(!Number.isSafeInteger(after)||w.balanceP<0||after>2147483647)throw new ConflictException('Wallet capacity exceeded');
      const oldJournal=await tx.journalEntry.findUnique({where:{entryNo:original.journalEntryNo},include:{lines:{take:4}}});if(!oldJournal)throw new ConflictException('Original journal missing');
      const updated=await tx.loan.updateMany({where:{id:loanId,status:r.loanStatus,totalPaidP:r.paidP,remainingBalanceP:r.remainingP},data:{status:'active',totalPaidP:r.restoredPaidP,remainingBalanceP:r.restoredRemainingP,nextPaymentDate:r.restoredNextDueDate}});if(updated.count!==1)throw new ConflictException('Loan changed');
      const changed=await tx.wallet.updateMany({where:{id:w.id,userId:loan.applicantId,type:'main',currency:'GHS',status:'active',balanceP:w.balanceP},data:{balanceP:after}});if(changed.count!==1)throw new ConflictException('Wallet changed');
      const journal=await this.journal.post(actor.name,'Synthetic repayment reversal '+original.reference,'reversal:'+original.journalEntryNo,oldJournal.lines.map(l=>({account:l.account,debit:toGhs(l.creditP),credit:toGhs(l.debitP),memo:l.memo??undefined})),u.sub,tx);
      const transactionRef='REV-'+original.reference;
      await tx.txn.create({data:{userId:loan.applicantId,type:'loan_repayment_reversal',amountP:r.amountP,description:'Synthetic staff-approved repayment reversal',reference:transactionRef,category:'Loan correction',balanceAfterP:after}});
      const postedAt=new Date();if(loan.repayments.some(p=>p.createdAt>=postedAt))throw new ConflictException('Ambiguous receipt chronology; retry');
      const posting=await tx.loanRepaymentReversal.create({data:{loanId,receiptId:r.receiptId,reviewId:r.id,postedBy:u.sub,postedAt,journalEntryNo:journal.entryNo,transactionRef,balanceBeforeP:w.balanceP,balanceAfterP:after,amountP:r.amountP,principalP:r.principalP,interestP:r.interestP,paidBeforeP:r.paidP,paidAfterP:r.restoredPaidP,remainingBeforeP:r.remainingP,remainingAfterP:r.restoredRemainingP}});
      await this.creditAudit(tx,u,'loan.repayment_correction.post',posting.id,{reviewId:r.id,receiptId:r.receiptId,journalEntryNo:journal.entryNo,transactionRef},'loan_repayment_reversal');
      await readVerifiedRepaymentHistory(tx,{...loan,totalPaidP:r.restoredPaidP,remainingBalanceP:r.restoredRemainingP},new Date());
      return {posting,replayed:false,authorization:'not_authorized'};
    });
  }
  async impairmentPreview(input:{evidenceFingerprint:string;asOf:string;ratesBps:number[];rationale:string}){
    const report=await this.portfolioMonitoring();
    if(report.evidenceFingerprint!==input.evidenceFingerprint||report.asOf!==input.asOf)throw new ConflictException('Portfolio evidence changed; reload before calculating');
    try{return impairmentScenario(report,input.ratesBps,input.rationale);}catch{throw new BadRequestException('Complete explicit scenario assumptions and valid portfolio evidence required');}
  }

  async scheduleFor(loanId:string,user:Pick<JwtPayload,'sub'|'role'>) {
    return prisma.$transaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{orderBy:[{createdAt:'asc'},{id:'asc'}],take:5001}}});
      if(!loan||(!['admin','accountant','compliance_officer'].includes(user.role)&&loan.applicantId!==user.sub)) throw new NotFoundException('Loan not found');
      if(!loan.quoteJson||!loan.disbursedAt) return {loanId,status:'unavailable',reason:loan.disbursedAt?'LEGACY_QUOTE_NOT_RECONCILED':'NOT_DISBURSED'};
      try {
        const quote=this.checkedQuote(loan);
        const history=await readVerifiedRepaymentHistory(tx,loan,new Date());
        const receipts=history.receipts,schedule=history.schedule;
        return {loanId,status:'available',currency:'GHS',...schedule,receipts:receipts.map(r=>({id:r.id,reference:r.reference,amountP:r.amountP,principalP:r.principalP,interestP:r.interestP,date:r.createdAt,journalEntryNo:r.journalEntryNo})),reversedReceipts:loan.repayments.filter(r=>history.reversed.has(r.id)).map(r=>({id:r.id,reference:r.reference,amountP:r.amountP,reversalJournal:history.links.find(c=>c.receiptId===r.id)!.journalEntryNo}))};
      } catch {return {loanId,status:'unavailable',reason:'RECONCILIATION_REQUIRED'};}
    });
  }

  private calculateProductQuote(product:LoanProduct,amount:number,term:number):LoanQuote {
    if (!product.isActive) throw new NotFoundException('Loan product not found or inactive');
    if (!Number.isFinite(amount)||amount<50||amount<toGhs(product.minAmountP)||amount>toGhs(product.maxAmountP)) throw new BadRequestException('Amount outside the product range');
    if (!Number.isInteger(term)||term<1||term>36||term<product.minTerm||term>product.maxTerm) throw new BadRequestException('Term outside the product range');
    try{return quoteLoan(toP(amount),product.interestRate,product.processingFeePercent,term,product.termUnit as TermUnit);}catch{throw new BadRequestException('Invalid loan product or quote');}
  }

  async previewQuote(dto:{productId:string;amount:number;term:number}) {
    const product=await prisma.loanProduct.findUnique({where:{id:dto.productId}});
    if(!product)throw new NotFoundException('Loan product not found or inactive');
    return {productId:product.id,productName:product.name,interestRate:product.interestRate,feeRate:product.processingFeePercent,status:'indicative_not_approved',quote:this.calculateProductQuote(product,dto.amount,dto.term)};
  }

  /** Customer applies. All products open an application; funds require a separate approved action. */
  async apply(user: JwtPayload, dto: { productId?: string; type: string; amount: number; termMonths: number; purpose: string; disbursementMethod?: 'momo' | 'mtn' | 'telecel' | 'at' | 'bank'; disbursementPhone?: string; guarantorName?: string; guarantorPhone?: string }) {
    if (user.role !== 'customer') {
      throw new ForbiddenException('Only authenticated customers can apply for their own loans');
    }
    const product = dto.productId
      ? await prisma.loanProduct.findUnique({ where: { id: dto.productId } })
      : await prisma.loanProduct.findFirst({ where: { name: { contains: dto.type }, isActive: true } });
    if (!product || !product.isActive) throw new NotFoundException('Loan product not found or inactive');
    const amountGhs = dto.amount;
    const quote = this.calculateProductQuote(product,amountGhs,dto.termMonths);

    const applicant = await this.store.findUserById(user.sub);
    const creditScore = 55 + Math.min(Math.round(applicant?.kycLevel === 'full' ? 20 : 8), 25);
    const method = dto.disbursementMethod ?? 'momo';
    // Applications are not disbursements. Even instant products require approved policy and funding authority.
    return prisma.$transaction(async tx => {
      const loan = await this.store.createLoan({
        applicantId:user.sub, applicantName:user.name, applicantPhone:user.phone, type:dto.type as 'business',
        amount:amountGhs, interestRate:product.interestRate, term:quote.term, termUnit:quote.unit,
        status:'pending', monthlyPayment:toGhs(quote.installments[0].amountP), remainingBalance:toGhs(quote.totalDueP), totalPaid:0,
        nextPaymentDate:'', startDate:'', endDate:'', purpose:dto.purpose, creditScore,
        branch:applicant?.branch || 'Accra Central', disbursementMethod:method,
      }, tx);
      await tx.loan.update({where:{id:loan.id},data:{quoteJson:JSON.stringify(quote)}});
      const row=await tx.loanApplication.create({data:{loanId:loan.id,applicantId:user.sub,applicantName:user.name,phone:user.phone,productName:product.name,amountP:quote.principalP,tenorMonths:quote.term,purpose:dto.purpose,stage:'new',branch:loan.branch,dailyRate:quote.unit==='days'?toGhs(quote.installments[0].amountP):null}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'loan.apply',entityType:'loan',entityId:loan.id,detail:JSON.stringify({productId:product.id,applicationId:row.id,quote})}});
      return {loan, application:this.mapApplication(row), quote};
    });
  }

  /** Officer pipeline — applications under review with appraisals and BM decisions. */
  private async staffBranch(tx:Tx,user:JwtPayload){const actor=await tx.user.findUnique({where:{id:user.sub},select:{branch:true}});if(!actor?.branch)throw new ForbiddenException('Staff branch is not assigned');return actor.branch;}
  async pipeline(user:JwtPayload): Promise<PipelineApplication[]> {
    const branch=user.role==='admin'?undefined:await this.staffBranch(prisma,user);
    const rows = await prisma.loanApplication.findMany({
      where:branch===undefined?{}:{branch},orderBy:[{submittedDate:'desc'},{id:'desc'}],take:501,
      include:{appraisals:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1},approval:true},
    });
    if(rows.length>500)throw new BadRequestException('Pipeline exceeds supported page size');
    return rows.map((row) => {
      const mapped = this.mapApplication(row);
      const appraisal = row.appraisals[0];
      if (appraisal) {
        mapped.appraisal = this.mapAppraisal(appraisal);
      }
      if (row.approval) {
        mapped.bmDecision = {
          status: row.approval.status,
          appraisalScore: row.approval.appraisalScore,
          creditGrade: row.approval.creditGrade,
          officerRecommendation: row.approval.officerRecommendation,
          decisionDate: row.approval.requestDate.toISOString(),
        };
      }
      return mapped;
    });
  }

  async affordability(loanId:string,user:JwtPayload,input:AffordabilityInputs){return this.creditTransaction(async tx=>{const app=await tx.loanApplication.findUnique({where:{loanId}});if(!app||app.branch!==await this.staffBranch(tx,user))throw new NotFoundException('No pipeline application for this loan');const loan=await tx.loan.findUnique({where:{id:loanId}});if(!loan||loan.status!=='pending')throw new BadRequestException('Pending reviewed application required');const q=this.checkedQuote(loan);try{return {...affordabilityPreview(q,input),loanId,principalP:q.principalP};}catch{throw new BadRequestException('Invalid monthly cash-flow estimates');}});}

  async approvalQueue(user:JwtPayload){const branch=user.role==='admin'?undefined:await this.staffBranch(prisma,user);const rows=await prisma.loanApprovalRequest.findMany({where:branch===undefined?{}:{application:{branch}},orderBy:[{requestDate:'desc'},{id:'desc'}],take:501});if(rows.length>500)throw new BadRequestException('Approval queue exceeds supported size');return rows.map(r=>({id:r.id,applicationId:r.applicationId,loanId:r.loanId,applicantName:r.applicantName,applicantId:r.applicantId,productName:r.productName,amount:toGhs(r.amountP),tenorMonths:r.tenorMonths,interestRate:r.interestRate,officerRecommendation:r.officerRecommendation,officerName:r.officerName,appraisalScore:r.appraisalScore,creditGrade:r.creditGrade,status:r.status,requestDate:r.requestDate.toISOString(),purpose:r.purpose,monthlyDeduction:toGhs(r.monthlyDeductionP)}));}

  /** Serializes stage, appraisal, branch and admin decisions with their audit evidence. */
  private async creditTransaction<T>(action:(tx:Tx)=>Promise<T>):Promise<T>{
    try{return await prisma.$transaction(action,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
    catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028','P2004'].includes(e.code))throw new ConflictException('Credit record changed; reload before retrying');throw e;}
  }
  private async creditAudit(tx:Tx,user:JwtPayload,action:string,id:string,detail:unknown,entityType='loan_application'){
    await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType,entityId:id,detail:JSON.stringify(detail)}});
  }
  async advance(loanId:string,user:JwtPayload,toStage:string):Promise<PipelineApplication>{
    return this.creditTransaction(async tx=>{
      const row=await tx.loanApplication.findUnique({where:{loanId}});if(!row||row.branch!==await this.staffBranch(tx,user))throw new NotFoundException('No pipeline application for this loan');
      const idx=STAGE_ORDER.indexOf(row.stage as typeof STAGE_ORDER[number]);if(idx<0||idx===STAGE_ORDER.length-1||STAGE_ORDER[idx+1]!==toStage)throw new BadRequestException('Stage order violation');
      const loan=await tx.loan.findUnique({where:{id:loanId}});if(!loan||loan.status!=='pending')throw new BadRequestException('Loan is not pending review');
      if(toStage==='recommended')await this.createBmRequest(tx,loanId,row,user.name);
      const changed=await tx.loanApplication.updateMany({where:{id:row.id,stage:row.stage},data:{stage:toStage,officerName:user.name}});if(changed.count!==1)throw new ConflictException('Application changed');
      await this.creditAudit(tx,user,'loan.advance',row.id,{from:row.stage,to:toStage});return this.mapApplication({...row,stage:toStage,officerName:user.name});
    });
  }
  async appraise(loanId:string,user:JwtPayload,dto:{character:number;capacity:number;capital:number;collateral:number;conditions:number;fieldVisitDate?:string;businessLocation?:string;notes?:string;recommendation:'approve'|'reject'|'reduce_amount';recommendedAmount?:number;aiRationale?:string;aiFlags?:string}):Promise<PipelineApplication>{
    return this.creditTransaction(async tx=>{
      const row=await tx.loanApplication.findUnique({where:{loanId},include:{approval:true}});if(!row||row.branch!==await this.staffBranch(tx,user))throw new NotFoundException('No pipeline application for this loan');
      if(!['field_visit','appraisal'].includes(row.stage)||row.approval)throw new BadRequestException('Appraisal is not editable at this stage');
      const loan=await tx.loan.findUnique({where:{id:loanId}});if(!loan||loan.status!=='pending')throw new BadRequestException('Loan is not pending review');
      if(!dto.businessLocation?.trim()||!dto.notes?.trim())throw new BadRequestException('Business location and field notes required');
      const recommended=dto.recommendedAmount===undefined?null:toP(dto.recommendedAmount);
      if((dto.recommendation==='approve'&&recommended!==null&&recommended!==row.amountP)||(dto.recommendation==='reduce_amount'&&(recommended===null||recommended<=0||recommended>=row.amountP)))throw new BadRequestException('Recommendation amount conflicts with the application');
      if(dto.aiFlags){try{const v=JSON.parse(dto.aiFlags);if(!Array.isArray(v)||v.length>30||v.some(x=>typeof x!=='string'||x.length>500))throw Error();}catch{throw new BadRequestException('Invalid appraisal flags');}}
      const appraisal=await tx.loanAppraisal.create({data:{applicationId:row.id,character:dto.character,capacity:dto.capacity,capital:dto.capital,collateral:dto.collateral,conditions:dto.conditions,fieldVisitDate:dto.fieldVisitDate,businessLocation:dto.businessLocation,notes:dto.notes,recommendation:dto.recommendation,recommendedAmountP:recommended,officerName:user.name,aiRationale:dto.aiRationale,aiFlags:dto.aiFlags,aiAssistedAt:dto.aiRationale?new Date().toISOString():null}});
      await this.creditAudit(tx,user,'loan.appraise',row.id,{appraisalId:appraisal.id,recommendation:dto.recommendation,aiAssisted:!!dto.aiRationale});return {...this.mapApplication(row),appraisal:this.mapAppraisal(appraisal)};
    });
  }
  async bmDecision(loanId:string,user:JwtPayload,dto:{decision:'approve'|'reject';reason?:string}):Promise<PipelineApplication>{
    return this.creditTransaction(async tx=>{
      const row=await tx.loanApplication.findUnique({where:{loanId},include:{approval:true,appraisals:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1}}});if(!row||row.branch!==await this.staffBranch(tx,user))throw new NotFoundException('No pipeline application for this loan');
      if(row.stage!=='recommended'||row.approval?.status!=='pending_bm')throw new BadRequestException('No pending branch approval');
      const loan=await tx.loan.findUnique({where:{id:loanId}});if(!loan||loan.status!=='pending')throw new BadRequestException('Loan is not pending review');
      if(dto.decision==='approve')this.requireApprovalEvidence(row,loan);
      const stage=dto.decision==='approve'?'approved':'rejected';
      const changed=await tx.loanApprovalRequest.updateMany({where:{id:row.approval.id,status:'pending_bm'},data:{status:stage}});if(changed.count!==1)throw new ConflictException('Branch decision changed');
      const updated=await tx.loanApplication.updateMany({where:{id:row.id,stage:'recommended'},data:{stage}});if(updated.count!==1)throw new ConflictException('Application changed');
      await this.creditAudit(tx,user,'loan.bm_decision',row.id,{decision:dto.decision,reason:dto.reason,appraisalId:row.appraisals[0]?.id,approvalId:row.approval.id});return this.mapApplication({...row,stage});
    });
  }
  async review(loanId:string,user:JwtPayload,dto:{action:'approve'|'reject';reason?:string}){
    return this.creditTransaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId}});if(!loan)throw new NotFoundException('Loan not found');if(loan.status!=='pending')throw new BadRequestException('Loan is not pending review');
      const app=await tx.loanApplication.findUnique({where:{loanId},include:{approval:true,appraisals:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1}}});
      if(dto.action==='approve'){if(!app||app.stage!=='approved'||app.approval?.status!=='approved')throw new BadRequestException('Approved appraisal and branch decision required');this.requireApprovalEvidence(app,loan);}
      const status=dto.action==='approve'?'approved':'rejected';
      const changed=await tx.loan.updateMany({where:{id:loanId,status:'pending'},data:{status,reviewedBy:user.name,reviewDate:new Date().toISOString(),...(status==='rejected'?{rejectionReason:dto.reason||'Did not meet lending criteria'}:{})}});if(changed.count!==1)throw new ConflictException('Loan changed');
      if(status==='rejected'&&app){await tx.loanApplication.update({where:{id:app.id},data:{stage:'rejected'}});if(app.approval&&['pending_bm','approved'].includes(app.approval.status))await tx.loanApprovalRequest.update({where:{id:app.approval.id},data:{status:'rejected'}});}
      await this.creditAudit(tx,user,'loan.'+dto.action,loanId,{reason:dto.reason,amountP:loan.amountP,appraisalId:app?.appraisals[0]?.id},'loan');return this.store.updateLoan(loanId,{},tx);
    });
  }


  // Evidence only. No destination account, provider request, balance change or payout authorization.
  private async externalPayoutSource(tx:Tx,loanId:string){
    const loan=await tx.loan.findUnique({where:{id:loanId}});
    if(!loan||loan.status!=='approved'||loan.disbursedAt||!loan.quoteJson)throw new BadRequestException('Undisbursed approved loan required');
    const app=await tx.loanApplication.findUnique({where:{loanId},include:{approval:true,appraisals:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1}}});
    if(!app||app.stage!=='approved'||app.approval?.status!=='approved'||app.applicantId!==loan.applicantId||app.approval.loanId!==loanId||app.approval.applicantId!==loan.applicantId)throw new BadRequestException('Matching independent branch approval required');
    this.requireApprovalEvidence(app,loan);
    const q=this.checkedQuote(loan);
    return {amountP:q.netP,quoteHash:createHash('sha256').update(loan.quoteJson).digest('hex'),approvalId:app.approval.id,appraisalId:app.appraisals[0].id};
  }
  async externalPayoutReviews(loanId:string){
    return this.creditTransaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId},select:{status:true,disbursedAt:true}});
      if(!loan)throw new NotFoundException('Loan not found');
      const rows=await tx.loanExternalPayoutReview.findMany({where:{loanId},orderBy:{revision:'desc'},take:101});
      if(rows.length>100)throw new ConflictException('Review history exceeds supported limit');
      let source:Awaited<ReturnType<LoansService['externalPayoutSource']>>|null=null;
      try{source=await this.externalPayoutSource(tx,loanId);}catch(e){if(!(e instanceof BadRequestException))throw e;}
      const matches=(r:typeof rows[number])=>!!source&&r.amountP===source.amountP&&r.quoteHash===source.quoteHash&&r.approvalId===source.approvalId&&r.appraisalId===source.appraisalId;
      return {scope:'external_loan_payout_review_only',authorization:'not_authorized',loanStatus:loan.status,rows:rows.map(({quoteHash,approvalId,appraisalId,preparedBy,reviewedBy,...r})=>({...r,sourceCurrent:matches({...r,quoteHash,approvalId,appraisalId,preparedBy,reviewedBy}),independentReview:!!reviewedBy&&reviewedBy!==preparedBy}))};
    });
  }
  async prepareExternalPayoutReview(loanId:string,user:JwtPayload,dto:{requestId:string;channel:'momo'|'bank'}){
    return this.creditTransaction(async tx=>{
      if((await tx.user.findUnique({where:{id:user.sub},select:{role:true}}))?.role!=='admin')throw new ForbiddenException('Administrator required');
      const old=await tx.loanExternalPayoutReview.findUnique({where:{requestId:dto.requestId}});
      if(old){if(old.loanId!==loanId||old.channel!==dto.channel||old.preparedBy!==user.sub)throw new ConflictException('Request ID already used');return {id:old.id,status:old.status,amountP:old.amountP,replayed:true,authorization:'not_authorized'};}
      const source=await this.externalPayoutSource(tx,loanId);
      const latest=await tx.loanExternalPayoutReview.findFirst({where:{loanId},orderBy:{revision:'desc'}});
      if(latest&&latest.status!=='rejected')throw new ConflictException('Existing review must be resolved');
      const r=await tx.loanExternalPayoutReview.create({data:{loanId,requestId:dto.requestId,channel:dto.channel,revision:(latest?.revision??0)+1,preparedBy:user.sub,...source}});
      await this.creditAudit(tx,user,'loan.external_payout.prepare',r.id,{loanId,amountP:r.amountP,authorization:'not_authorized'},'loan_external_payout_review');
      return {id:r.id,status:r.status,amountP:r.amountP,replayed:false,authorization:'not_authorized'};
    });
  }
  async decideExternalPayoutReview(loanId:string,id:string,user:JwtPayload,decision:'reviewed'|'rejected'){
    return this.creditTransaction(async tx=>{
      if((await tx.user.findUnique({where:{id:user.sub},select:{role:true}}))?.role!=='accountant')throw new ForbiddenException('Accountant required');
      const r=await tx.loanExternalPayoutReview.findUnique({where:{id}});
      if(!r||r.loanId!==loanId)throw new NotFoundException('Review not found');
      if(r.preparedBy===user.sub)throw new ForbiddenException('Independent review required');
      if(r.status!=='pending'){if(r.reviewedBy===user.sub&&r.status===decision)return {id,status:r.status,replayed:true,authorization:'not_authorized'};throw new ConflictException('Review already decided');}
      if(decision==='reviewed'){const s=await this.externalPayoutSource(tx,loanId);if(r.amountP!==s.amountP||r.quoteHash!==s.quoteHash||r.approvalId!==s.approvalId||r.appraisalId!==s.appraisalId)throw new ConflictException('Source changed; reject and prepare current evidence');}
      const updated=await tx.loanExternalPayoutReview.updateMany({where:{id,status:'pending'},data:{status:decision,reviewedBy:user.sub,reviewedAt:new Date()}});
      if(updated.count!==1)throw new ConflictException('Review changed');
      await this.creditAudit(tx,user,'loan.external_payout.review',id,{loanId,decision,authorization:'not_authorized'},'loan_external_payout_review');
      return {id,status:decision,replayed:false,authorization:'not_authorized'};
    });
  }

  /** Admin disburses an approved loan — the only path that moves money for reviewed products. */
  async disburse(loanId: string, user: JwtPayload, dto: { method: 'wallet' | 'momo' | 'bank'; number?: string }) {
    // External settlement must come through a verified provider workflow, not an internal credit.
    if (dto.method !== 'wallet') throw new BadRequestException('External payout requires verified settlement; unavailable in this release');
    return this.creditTransaction(async tx => {
      const loan=await tx.loan.findUnique({where:{id:loanId}});
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status!=='approved' || loan.disbursedAt) throw new BadRequestException('Loan is not eligible for disbursement');
      if (!loan.quoteJson) throw new BadRequestException('Legacy loan needs an approved quote');
      const quote=this.checkedQuote(loan);
      const app=await tx.loanApplication.findUnique({where:{loanId},include:{approval:true,appraisals:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1}}});
      if (!app || app.stage!=='approved' || app.approval?.status!=='approved') throw new BadRequestException('Independent branch approval required');
      this.requireApprovalEvidence(app,loan);
      const start=new Date();
      const claimed=await tx.loan.updateMany({where:{id:loanId,status:'approved',disbursedAt:null},data:{status:'active',disbursedAt:start,disbursementMethod:'wallet',startDate:dueDate(start,0,quote.unit),endDate:dueDate(start,quote.term,quote.unit),nextPaymentDate:dueDate(start,1,quote.unit),remainingBalanceP:quote.totalDueP}});
      if (claimed.count!==1) throw new BadRequestException('Loan already processed');
      const credit=await this.store.credit(loan.applicantId,toGhs(quote.netP),{type:'loan_disbursement',description:'Loan credited to internal wallet',reference:'LOAN-'+loan.id,category:'Loan',counterpartName:'Internal wallet'},'loan_disbursement',tx);
      const lines: JournalLineDto[]=[{account:LOAN_PORTFOLIO,debit:toGhs(quote.principalP)},{account:MEMBER_WALLET,credit:toGhs(quote.netP)}];
      if(quote.feeP) lines.push({account:FEE_INCOME,credit:toGhs(quote.feeP)});
      const entry=await this.journal.post(user.name,'Internal wallet loan disbursement','loan_disbursement',lines,user.sub,tx);
      await tx.loanApplication.update({where:{id:app.id},data:{stage:'disbursed'}});
      await tx.loanApprovalRequest.update({where:{applicationId:app.id},data:{status:'disbursed'}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'loan.disburse',entityType:'loan',entityId:loan.id,detail:JSON.stringify({reference:credit.reference,quote,journal:entry.entryNo,method:'wallet'})}});
      const updated=await this.store.updateLoan(loanId,{},tx);
      return {loan:updated,walletBalance:credit.balanceAfter,journalEntryNos:[entry.entryNo],reference:credit.reference};
    });
  }

  private async requireRepaymentPostings(tx:Tx,loanId:string,applicantId:string,receipts:Parameters<typeof verifyRepaymentPostings>[2]){
    if(receipts.length>5000)throw new BadRequestException('Repayment posting evidence limit exceeded');
    try{
      // Bounded queries avoid SQLite parameter limits and detect malformed journal line counts.
      for(let i=0;i<receipts.length;i+=200){
        const batch=receipts.slice(i,i+200),refs=batch.map(r=>r.reference),journalRefs=batch.map(r=>r.journalEntryNo).filter((r):r is string=>!!r);
        const journals=await tx.journalEntry.findMany({where:{entryNo:{in:journalRefs}},select:{entryNo:true,source:true,postedByUserId:true,lines:{take:4,select:{account:true,debitP:true,creditP:true}}}});
        const transactions=await tx.txn.findMany({where:{reference:{in:refs}},select:{reference:true,userId:true,type:true,amountP:true,currency:true,status:true,balanceAfterP:true}});
        const reversals=await tx.journalEntry.count({where:{source:{in:journalRefs.map(r=>'reversal:'+r)}}});
        verifyRepaymentPostings(loanId,applicantId,batch,journals,transactions,reversals);
      }
    }catch{throw new BadRequestException('Loan repayment posting evidence requires reconciliation');}
  }

  async repaymentReceipt(loanId:string,requestId:string,user:JwtPayload){
    return prisma.$transaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{take:5001}}});
      if(!loan||loan.applicantId!==user.sub||user.role!=='customer')throw new NotFoundException('Loan not found');
      const receipt=await tx.loanRepayment.findUnique({where:{loanId_requestId:{loanId,requestId}}});
      // Absence is not proof a previously submitted request cannot still commit.
      if(receipt){const h=await readVerifiedRepaymentHistory(tx,loan,new Date());const reversal=h.links.find(c=>c.receiptId===receipt.id);if(reversal)return {status:'reversed',receipt,reversal};}
      return receipt?{status:'confirmed',receipt}:{status:'not_found',receipt:null};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }

  async repayWallet(loanId: string, user: JwtPayload, dto: {amount:number;requestId:string},fullSettlement=false) {
    const amountP=toP(dto.amount);
    return this.creditTransaction(async tx=>{
      const loan=await tx.loan.findUnique({where:{id:loanId},include:{repayments:{take:5001}}});
      if(!loan || loan.applicantId!==user.sub) throw new NotFoundException('Loan not found');
      const prior=await tx.loanRepayment.findUnique({where:{loanId_requestId:{loanId,requestId:dto.requestId}}});
      if(prior) {
        if(prior.amountP!==amountP||fullSettlement&&prior.remainingP!==0) throw new BadRequestException('Request ID already used with different settlement terms');
        const h=await readVerifiedRepaymentHistory(tx,loan,new Date());if(h.reversed.has(prior.id))throw new ConflictException('Original payment was reversed; do not retry this request');
        return {receipt:prior,replayed:true};
      }
      if(loan.status!=='active'||!loan.quoteJson||!loan.disbursedAt) throw new BadRequestException('Loan is not eligible for repayment');
      const quote=this.checkedQuote(loan);
      let history:Awaited<ReturnType<typeof readVerifiedRepaymentHistory>>;
      try{history=await readVerifiedRepaymentHistory(tx,loan,new Date());}catch{throw new BadRequestException('Loan repayment evidence requires reconciliation');}
      if(fullSettlement&&(amountP<=0||amountP!==loan.remainingBalanceP))throw new ConflictException('Contractual payoff changed; refresh verified balance before settlement');
      let allocation: ReturnType<typeof allocatePayment>;
      try { allocation=allocatePayment(quote,loan.totalPaidP,amountP); }
      catch { throw new BadRequestException('Repayment exceeds outstanding balance or is invalid'); }
      if(fullSettlement&&allocation.remainingP!==0)throw new ConflictException('Full settlement must extinguish the contractual balance');
      const changed=await tx.loan.updateMany({where:{id:loanId,status:'active',totalPaidP:loan.totalPaidP,remainingBalanceP:loan.remainingBalanceP},data:{totalPaidP:{increment:amountP},remainingBalanceP:allocation.remainingP,status:allocation.remainingP===0?'repaid':'active',nextPaymentDate:allocation.remainingP===0?null:dueDate(loan.disbursedAt,allocation.completed+1,quote.unit)}});
      if(changed.count!==1) throw new BadRequestException('Loan changed; refresh before retrying');
      const reference='REPAY-'+loanId+'-'+dto.requestId;
      const debit=await this.store.debit(user.sub,dto.amount,{type:'loan_repayment',description:'Loan repayment from wallet',reference,category:'Loan'},tx);
      const lines:JournalLineDto[]=[{account:MEMBER_WALLET,debit:dto.amount}];
      if(allocation.principalP) lines.push({account:LOAN_PORTFOLIO,credit:toGhs(allocation.principalP)});
      if(allocation.interestP) lines.push({account:FEE_INCOME,credit:toGhs(allocation.interestP)});
      const entry=await this.journal.post(user.name,'Wallet loan repayment','loan_repayment',lines,user.sub,tx);
      const createdAt=new Date();if(history.links.some(c=>c.postedAt>=createdAt))throw new ConflictException('Ambiguous correction chronology; retry');
      const receipt=await tx.loanRepayment.create({data:{loanId,createdAt,requestId:dto.requestId,amountP,principalP:allocation.principalP,interestP:allocation.interestP,remainingP:allocation.remainingP,balanceAfterP:toP(debit.balanceAfter),reference,journalEntryNo:entry.entryNo}});
      await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action:'loan.repay',entityType:'loan',entityId:loanId,detail:JSON.stringify({receiptId:receipt.id,reference,amountP,allocation,journal:entry.entryNo})}});
      return {receipt,replayed:false};
    });
  }

  // ---------- helpers ----------
  private checkedQuote(loan:{quoteJson:string|null;amountP:number;term:number;termUnit:string}){
    try{if(!loan.quoteJson)throw Error();const q=JSON.parse(loan.quoteJson) as LoanQuote;const t=new Date('2026-01-01T00:00:00Z');loanSchedule(q,t,0,t);if(q.principalP!==loan.amountP||q.term!==loan.term||q.unit!==loan.termUnit||!Number.isSafeInteger(q.feeP)||q.feeP<0||q.netP!==q.principalP-q.feeP||q.netP<=0)throw Error();return q;}catch{throw new BadRequestException('Reconciled contractual quote required');}
  }
  private appraisalScore(a:{character:number;capacity:number;capital:number;collateral:number;conditions:number}){const scores=[a.character,a.capacity,a.capital,a.collateral,a.conditions];if(scores.some(v=>!Number.isInteger(v)||v<1||v>5))throw new BadRequestException('Invalid appraisal scores');const score=scores.reduce((t,v)=>t+v,0)*4;return {score,grade:score>=80?'A':score>=70?'B':score>=60?'C':score>=50?'D':'E'};}
  private requireApprovalEvidence(app:{amountP:number;appraisals:{character:number;capacity:number;capital:number;collateral:number;conditions:number;recommendation:string;recommendedAmountP:number|null}[];approval:{amountP:number;appraisalScore:number;creditGrade:string;officerRecommendation:string;monthlyDeductionP:number;tenorMonths:number}|null},loan:{quoteJson:string|null;amountP:number;term:number;termUnit:string}){
    const a=app.appraisals[0],b=app.approval,q=this.checkedQuote(loan);if(!a||!b||a.recommendation!=='approve'||(a.recommendedAmountP!==null&&a.recommendedAmountP!==q.principalP)||app.amountP!==q.principalP||b.amountP!==q.principalP||b.tenorMonths!==q.term||b.officerRecommendation!=='approve'||b.monthlyDeductionP!==q.installments[0].amountP)throw new BadRequestException('Matching approved appraisal and original quote required');const {score,grade}=this.appraisalScore(a);if(b.appraisalScore!==score||b.creditGrade!==grade)throw new BadRequestException('Branch appraisal evidence differs; reconciliation required');
  }
  private async createBmRequest(tx:Tx,loanId:string,app:{id:string;applicantId:string;applicantName:string;productName:string;amountP:number;tenorMonths:number;purpose:string},officerName:string){
    const latest=await tx.loanAppraisal.findFirst({where:{applicationId:app.id},orderBy:[{createdAt:'desc'},{id:'desc'}]});if(!latest)throw new BadRequestException('Save the 5C appraisal before branch review');if(latest.recommendation==='reduce_amount')throw new BadRequestException('Reduced amount requires a revised contractual quote before branch review');if(!['approve','reject'].includes(latest.recommendation))throw new BadRequestException('Invalid appraisal recommendation');
    const loan=await tx.loan.findUnique({where:{id:loanId}});if(!loan)throw new NotFoundException('Loan not found');const q=this.checkedQuote(loan);if(q.principalP!==app.amountP||q.term!==app.tenorMonths||(latest.recommendation==='approve'&&latest.recommendedAmountP!==null&&latest.recommendedAmountP!==q.principalP))throw new BadRequestException('Application quote mismatch');const {score,grade}=this.appraisalScore(latest);
    await tx.loanApprovalRequest.create({data:{applicationId:app.id,loanId,applicantName:app.applicantName,applicantId:app.applicantId,productName:app.productName,amountP:q.principalP,tenorMonths:q.term,interestRate:loan.interestRate,officerRecommendation:latest.recommendation,officerName,appraisalScore:score,creditGrade:grade,purpose:app.purpose,monthlyDeductionP:q.installments[0].amountP}});
  }

  private mapApplication(row: { id: string; loanId: string; applicantId: string; applicantName: string; phone: string; productName: string; amountP: number; tenorMonths: number; purpose: string; stage: string; submittedDate: Date; branch: string | null; dailyRate: number | null; officerName: string | null }): PipelineApplication {
    return {
      id: row.id, loanId: row.loanId, applicantId: row.applicantId, applicantName: row.applicantName,
      phone: row.phone, productName: row.productName, amount: toGhs(row.amountP), tenorMonths: row.tenorMonths,
      purpose: row.purpose, stage: row.stage as PipelineApplication['stage'],
      submittedDate: row.submittedDate.toISOString(), branch: row.branch ?? undefined,
      dailyRate: row.dailyRate ?? undefined, officerName: row.officerName ?? undefined,
    };
  }

  private mapAppraisal(a: { character: number; capacity: number; capital: number; collateral: number; conditions: number; fieldVisitDate: string | null; businessLocation: string | null; notes: string | null; recommendation: string; recommendedAmountP: number | null; officerName: string; aiRationale: string | null; aiFlags: string | null; aiAssistedAt: string | null }): PipelineAppraisal {
    return {
      character: a.character, capacity: a.capacity, capital: a.capital, collateral: a.collateral, conditions: a.conditions,
      fieldVisitDate: a.fieldVisitDate ?? undefined, businessLocation: a.businessLocation ?? undefined,
      notes: a.notes ?? undefined, recommendation: a.recommendation as PipelineAppraisal['recommendation'],
      recommendedAmount: a.recommendedAmountP ? toGhs(a.recommendedAmountP) : undefined,
      officerName: a.officerName, aiRationale: a.aiRationale ?? undefined,
      aiFlags: a.aiFlags ? (JSON.parse(a.aiFlags) as string[]) : undefined,
      aiAssistedAt: a.aiAssistedAt ?? undefined,
    };
  }
}
