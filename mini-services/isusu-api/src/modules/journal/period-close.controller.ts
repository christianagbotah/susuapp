import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsString,MaxLength,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {Roles} from '../../common/decorators/roles.decorator';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {JwtPayload} from '../../data/types';
import {completedPeriod,closeFingerprint,MAX_CLOSE_ENTRIES,type CloseEntry} from './period-close';
class PrepareDto {@IsString() @MaxLength(7) period:string;@IsString() @MinLength(5) @MaxLength(500) note:string;}
class ReviewDto {@IsIn(['closed','rejected']) decision:'closed'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
function note(v:string){const n=v.trim();if(n.length<5)throw new BadRequestException('Substantive note required');return n;}
function validateMonth(p:string){try{return completedPeriod(p);}catch{throw new BadRequestException('Select a completed calendar month');}}
async function lock(tx:Prisma.TransactionClient){
 if(/^postgres(?:ql)?:/i.test(process.env.DATABASE_URL??''))await tx.$executeRaw`LOCK TABLE "AccountingPeriodClose", "JournalEntry", "JournalLine" IN SHARE ROW EXCLUSIVE MODE`;
}
async function snapshot(tx:Prisma.TransactionClient,period:string){
 const {cutoff}=validateMonth(period),where={date:{lt:cutoff}};
 const count=await tx.journalEntry.count({where});
 if(count>MAX_CLOSE_ENTRIES)throw new BadRequestException('Complete cutoff history exceeds supported limit');
 const entries:CloseEntry[]=[];let after:string|undefined;
 const read=(take:number)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,entryNo:true,memo:true,source:true,postedBy:true,postedByUserId:true,lines:{take:101,select:{id:true,account:true,debitP:true,creditP:true,memo:true}}}});
 while(entries.length<count){const size=Math.min(250,count-entries.length);const rows=await read(size);if(rows.length!==size)throw new ConflictException('Incomplete cutoff snapshot');entries.push(...rows);after=rows[rows.length-1].id;}
 if((await read(1)).length)throw new ConflictException('Cutoff snapshot changed');
 try{return closeFingerprint(period,entries);}catch{throw new BadRequestException('Complete balanced journal evidence could not be verified');}
}
const txOptions={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000};
function fail(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Accounting cutoff changed; reload before retrying');throw e;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,id:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'accounting_period_close',entityId:id,detail:'Recorded journal cutoff only; not certified financial statements'}});}
@Controller('accounting/periods') @UseGuards(JwtAuthGuard,RolesGuard)
export class PeriodCloseController{
 @Get() @Header('Cache-Control','no-store') @Roles('accountant','admin','compliance_officer')
 async list(){const rows=await prisma.accountingPeriodClose.findMany({orderBy:[{cutoff:'desc'},{revision:'desc'}],take:501});if(rows.length>500)throw new BadRequestException('Cutoff history exceeds supported limit');return {authorization:'not_authorized',records:rows};}
 @Post() @Roles('admin')
 async prepare(@CurrentUser() user:JwtPayload,@Body() dto:PrepareDto){const n=note(dto.note),{cutoff}=validateMonth(dto.period);try{return await prisma.$transaction(async tx=>{
 await lock(tx);
 if(await tx.accountingPeriodClose.findFirst({where:{OR:[{status:'draft'},{status:'closed',cutoff:{gte:cutoff}}]}}))throw new ConflictException('Resolve pending review or choose a later cutoff');
 const latest=await tx.accountingPeriodClose.findFirst({where:{period:dto.period},orderBy:{revision:'desc'}});
 const s=await snapshot(tx,dto.period);const row=await tx.accountingPeriodClose.create({data:{period:dto.period,revision:(latest?.revision??0)+1,cutoff,snapshotHash:s.snapshotHash,entryCount:s.entryCount,preparedBy:user.sub,preparationNote:n}});
 await audit(tx,user,'accounting.period.prepare',row.id);return {...row,authorization:'not_authorized'};
 },txOptions);}catch(e){fail(e);}}
 @Post(':id/decision') @HttpCode(200) @Roles('accountant')
 async decide(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:ReviewDto){const n=note(dto.note);try{return await prisma.$transaction(async tx=>{
 await lock(tx);const row=await tx.accountingPeriodClose.findUnique({where:{id}});if(!row)throw new NotFoundException('Cutoff proposal not found');
 if(row.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');
 if(row.status!=='draft')throw new ConflictException('Cutoff already reviewed');
 if(dto.decision==='closed'){if(await tx.accountingPeriodClose.findFirst({where:{status:'closed',cutoff:{gte:row.cutoff}}}))throw new ConflictException('Cutoff already closed');const s=await snapshot(tx,row.period);if(+s.cutoff!==+row.cutoff||s.snapshotHash!==row.snapshotHash||s.entryCount!==row.entryCount)throw new ConflictException('Journal evidence changed; reject and prepare again');}
 const updated=await tx.accountingPeriodClose.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:n}});if(updated.count!==1)throw new ConflictException('Cutoff changed');
 await audit(tx,user,'accounting.period.'+dto.decision,id);return {id,status:dto.decision,authorization:'not_authorized'};
 },txOptions);}catch(e){fail(e);}}
}
