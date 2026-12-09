import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,Query,UseGuards} from '@nestjs/common';
import {IsIn,IsInt,IsString,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma,type Tx} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {Roles} from '../../common/decorators/roles.decorator';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {JwtPayload} from '../../data/types';
import {MAX_P} from '../wallets/individual-savings';
import {intakeDay,intakeSnapshot,intakeVariance} from './intake-reconciliation';
class CountDto {@IsString() @MaxLength(10) day:string;@IsString() @MaxLength(64) snapshotHash:string;@IsInt() @Min(0) @Max(MAX_P) countedP:number;@IsString() @MinLength(5) @MaxLength(500) note:string;}
class ReviewDto {@IsIn(['confirm','reject']) decision:'confirm'|'reject';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const scope='recorded_agent_cash_intake_only';
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:10000};
async function actor(tx:Tx,u:JwtPayload){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true,branch:true}});if(!a||a.role!==u.role||!a.branch||!['teller','branch_manager'].includes(a.role))throw new ForbiddenException('Assigned branch and matching staff role required');return {...a,branch:a.branch};}
function note(s:string){const n=s.trim();if(n.length<5)throw new BadRequestException('Substantive note required');return n;}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Intake evidence changed; reload before further action');throw e;}
export async function snapshot(tx:Tx,day:string,tellerId:string,branch:string){
 let range:ReturnType<typeof intakeDay>;try{range=intakeDay(day);}catch{throw new BadRequestException('Select a valid Ghana calendar day');}
 // A posted synthetic cash correction is not proof of a physical cash return.
 // Until custody accounting is commissioned, neither affected day may certify intake.
 if(await tx.cashCorrection.count({where:{branch,status:'posted',OR:[{reviewedAt:{gte:range.start,lt:range.end}},{collection:{reviewedAt:{gte:range.start,lt:range.end}}}]}}))throw new BadRequestException('Cash correction requires independent physical custody reconciliation');
 const rows=await tx.cashCollection.findMany({where:{branch,reviewedBy:tellerId,state:'accepted',reviewedAt:{gte:range.start,lt:range.end}},take:2001,select:{id:true,reference:true,amountP:true,countedP:true,journalEntryNo:true,reviewedAt:true,reviewedBy:true,branch:true}});
 try{
 const s=intakeSnapshot(day,tellerId,branch,rows);
 // Validate the actual journal lines rather than accepting a receipt reference alone.
 const refs=rows.map(r=>r.journalEntryNo!);
 if(new Set(refs).size!==refs.length)throw Error();
 const journal=await tx.journalEntry.findMany({where:{entryNo:{in:refs}},select:{entryNo:true,source:true,postedByUserId:true,lines:{take:3,select:{account:true,debitP:true,creditP:true,memo:true}}}});
 if(refs.length&&await tx.journalEntry.count({where:{source:{in:refs.map(r=>'reversal:'+r)}}}))throw Error('Reversed intake requires investigation');
 const map=new Map(journal.map(j=>[j.entryNo,j]));
 for(const r of rows){const j=map.get(r.journalEntryNo!);if(!j||j.source!=='cash_collection_accepted'||j.postedByUserId!==tellerId||j.lines.length!==2||!j.lines.some(l=>l.account==='1010 Cash on Hand — Teller Chest'&&l.debitP===r.amountP&&l.creditP===0&&l.memo===r.reference)||!j.lines.some(l=>l.account==='2030 Member Wallet Liability'&&l.creditP===r.amountP&&l.debitP===0&&l.memo===r.reference))throw Error();}
 return s;
 }catch{throw new BadRequestException('Complete matched receipt and journal evidence unavailable');}
}
@Controller('cash-intake-reconciliation') @UseGuards(JwtAuthGuard,RolesGuard)
export class IntakeReconciliationController{
 @Get() @Header('Cache-Control','no-store') @Roles('teller','branch_manager')
 async list(@CurrentUser() u:JwtPayload,@Query('day') day:string){return prisma.$transaction(async tx=>{const a=await actor(tx,u);try{intakeDay(day);}catch{throw new BadRequestException('Invalid Ghana calendar day');}const records=await tx.cashIntakeReconciliation.findMany({where:{day,branch:a.branch,...(a.role==='teller'?{tellerId:a.id}:{})},orderBy:[{createdAt:'desc'},{id:'desc'}],take:501});if(records.length>500)throw new BadRequestException('Reconciliation records exceed supported limit');return {scope,authorization:'not_authorized',records,snapshot:a.role==='teller'?await snapshot(tx,day,a.id,a.branch):null};},options);}
 @Post() @Roles('teller')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:CountDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{const a=await actor(tx,u);const s=await snapshot(tx,dto.day,a.id,a.branch);if(s.snapshotHash!==dto.snapshotHash)throw new ConflictException('Intake receipts changed; reload and recount');let varianceP:number;try{varianceP=intakeVariance(s.expectedP,dto.countedP);}catch{throw new BadRequestException('A nonempty receipt snapshot and valid count are required');}
 const old=await tx.cashIntakeReconciliation.findFirst({where:{tellerId:a.id,day:dto.day,snapshotHash:s.snapshotHash},orderBy:{revision:'desc'}});if(old){if(old.countedP===dto.countedP&&old.note===n)return {scope,record:old,replayed:true};if(old.status!=='rejected')throw new ConflictException('This snapshot already has count evidence');}
 const r=await tx.cashIntakeReconciliation.create({data:{...s,revision:(old?.revision??0)+1,countedP:dto.countedP,varianceP,note:n}});await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'cash.intake.prepare',entityType:'cash_intake_reconciliation',entityId:r.id,detail:'Recorded intake only; no accounting adjustment'}});return {scope,record:r,replayed:false};},options);}catch(e){conflict(e);}}
 @Post(':id/review') @HttpCode(200) @Roles('branch_manager')
 async review(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:ReviewDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{const a=await actor(tx,u);const r=await tx.cashIntakeReconciliation.findUnique({where:{id}});if(!r||r.branch!==a.branch)throw new NotFoundException('Intake reconciliation not found');if(r.tellerId===a.id)throw new ForbiddenException('Independent review required');const status=dto.decision==='reject'?'rejected':r.varianceP===0?'matched':'exception';if(r.status!=='pending'){if(r.status===status&&r.reviewedBy===a.id&&r.reviewNote===n)return {scope,record:r,replayed:true};throw new ConflictException('Count already reviewed');}
 if(dto.decision==='confirm'){const s=await snapshot(tx,r.day,r.tellerId,r.branch);if(s.snapshotHash!==r.snapshotHash||s.receiptCount!==r.receiptCount||s.expectedP!==r.expectedP)throw new ConflictException('Intake changed; reject this snapshot and prepare a new count');}
 const data={status,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n};const changed=await tx.cashIntakeReconciliation.updateMany({where:{id,status:'pending'},data});if(changed.count!==1)throw new ConflictException('Count changed');await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'cash.intake.'+status,entityType:'cash_intake_reconciliation',entityId:r.id,detail:JSON.stringify({varianceP:r.varianceP,scope,adjustment:'not_posted'})}});return {scope,record:{...r,...data},replayed:false};},options);}catch(e){conflict(e);}}
}
