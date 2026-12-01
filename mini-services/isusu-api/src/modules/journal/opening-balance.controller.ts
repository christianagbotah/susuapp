import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Header,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {ArrayMaxSize,IsArray,IsIn,IsInt,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
import {Type} from 'class-transformer';
import {Prisma} from '@prisma/client';
import {prisma,type Tx} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {catalogVersion} from './account-catalog';
import {openingDate,openingEvidence,digest} from './opening-balance-evidence';
import {MAX_REPORT_ENTRIES,type JournalEvidence} from './trial-balance';
class RowDto {@Matches(/^\d{4}$/) code:string;@IsInt() @Min(0) @Max(2147483647) debitP:number;@IsInt() @Min(0) @Max(2147483647) creditP:number;@IsString() @MinLength(3) @MaxLength(120) reference:string;}
class EvidenceDto {@IsString() @MaxLength(10) day:string;@IsArray() @ArrayMaxSize(100) @ValidateNested({each:true}) @Type(()=>RowDto) rows:RowDto[];}
class PrepareDto extends EvidenceDto {@Matches(/^[a-f0-9]{64}$/) snapshotHash:string;@IsUUID('4') requestId:string;@IsString() @MinLength(5) @MaxLength(500) note:string;}
class DecisionDto {@IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:15000};
const scope='supplied_opening_evidence_only';
function substantive(v:string){const n=v.trim();if(n.length<5)throw new BadRequestException('Substantive note required');return n;}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Opening balance evidence changed; reload before retrying');throw e;}
async function snapshot(tx:Tx,dto:EvidenceDto){try{
 const now=new Date(),day=openingDate(dto.day,now),where={date:{lt:day}},count=await tx.journalEntry.count({where});if(count>MAX_REPORT_ENTRIES)throw Error();
 const rows:JournalEvidence[]=[];let after:string|undefined;
 const read=(take:number)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,lines:{take:101,select:{account:true,debitP:true,creditP:true}}}});
 while(rows.length<count){const size=Math.min(count-rows.length,250),page=await read(size);if(page.length!==size)throw Error();rows.push(...page);after=page[page.length-1].id;}
 if((await read(1)).length)throw Error();
 const catalog=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});
 return openingEvidence(dto.day,dto.rows,rows,catalog,now);
 }catch{throw new BadRequestException('Complete balanced opening evidence, independently reviewed chart and recorded journal history required');}}
async function actor(tx:Tx,u:JwtPayload,role:string){const a=await tx.user.findUnique({where:{id:u.sub},select:{id:true,name:true,role:true}});if(!a||a.role!==role)throw new ForbiddenException('Matching staff role required');return a;}
@Controller('accounting/opening-balances') @UseGuards(JwtAuthGuard,RolesGuard)
export class OpeningBalanceController{
 @Post('compare') @HttpCode(200) @Roles('admin','accountant')
 async compare(@Body() dto:EvidenceDto){return prisma.$transaction(async tx=>{const e=await snapshot(tx,dto);return {...e,evidenceHash:digest(JSON.stringify(e))};},opts);}
 @Get() @Header('Cache-Control','no-store') @Roles('admin','accountant','compliance_officer')
 async list(){const rows=await prisma.openingBalanceReview.findMany({orderBy:[{createdAt:'desc'},{id:'desc'}],take:101,select:{id:true,day:true,status:true,evidenceHash:true,preparedBy:true,preparationNote:true,reviewedBy:true,reviewedAt:true,reviewNote:true,createdAt:true}});if(rows.length>100)throw new BadRequestException('Opening evidence history exceeds supported size');return {scope,authorization:'not_authorized',records:rows};}
 @Get(':id') @Header('Cache-Control','no-store') @Roles('admin','accountant','compliance_officer')
 async detail(@Param('id') id:string){const r=await prisma.openingBalanceReview.findUnique({where:{id}});if(!r)throw new NotFoundException('Opening evidence not found');if(digest(r.evidenceJson)!==r.evidenceHash)throw new ConflictException('Opening evidence integrity failed');const {evidenceJson,...record}=r;return {scope,authorization:'not_authorized',record,evidence:JSON.parse(evidenceJson)};}
 @Post() @Roles('admin')
 async prepare(@CurrentUser() u:JwtPayload,@Body() dto:PrepareDto){const n=substantive(dto.note);try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'admin'),e=await snapshot(tx,dto),evidenceJson=JSON.stringify(e),evidenceHash=digest(evidenceJson);
 if(dto.snapshotHash!==evidenceHash)throw new ConflictException('Opening comparison changed; reload before saving');
 const old=await tx.openingBalanceReview.findUnique({where:{requestId:dto.requestId}});if(old){if(old.preparedBy!==a.id||old.evidenceHash!==evidenceHash||old.preparationNote!==n)throw new ConflictException('Request already used for different evidence');return {scope,authorization:'not_authorized',id:old.id,status:old.status,replayed:true};}
 if(await tx.openingBalanceReview.findFirst({where:{day:dto.day,status:{in:['draft','reviewed']}}}))throw new ConflictException('Opening evidence already pending or reviewed; no replacement authorized');
 const r=await tx.openingBalanceReview.create({data:{requestId:dto.requestId,day:dto.day,evidenceJson,evidenceHash,preparedBy:a.id,preparationNote:n}});
 await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'accounting.opening.prepare',entityType:'opening_balance_review',entityId:r.id,detail:'Supplied evidence only; no journal posting'}});
 return {scope,authorization:'not_authorized',id:r.id,status:r.status,replayed:false};
 },opts);}catch(e){conflict(e);}}
 @Post(':id/decision') @HttpCode(200) @Roles('accountant')
 async review(@CurrentUser() u:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){const n=substantive(dto.note);try{return await prisma.$transaction(async tx=>{
 const a=await actor(tx,u,'accountant'),r=await tx.openingBalanceReview.findUnique({where:{id}});if(!r)throw new NotFoundException('Opening evidence not found');if(r.preparedBy===a.id)throw new ForbiddenException('Independent review required');if(r.status!=='draft')throw new ConflictException('Opening evidence already reviewed');
 if(dto.decision==='reviewed'){if(digest(r.evidenceJson)!==r.evidenceHash)throw new ConflictException('Evidence integrity failed');const e=JSON.parse(r.evidenceJson);const current=await snapshot(tx,{day:r.day,rows:e.comparisons.map((x:RowDto)=>({code:x.code,debitP:x.debitP,creditP:x.creditP,reference:x.reference}))});if(digest(JSON.stringify(current))!==r.evidenceHash)throw new ConflictException('Opening evidence changed; reject and prepare again');}
 const changed=await tx.openingBalanceReview.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:a.id,reviewedAt:new Date(),reviewNote:n}});if(changed.count!==1)throw new ConflictException('Opening evidence changed');
 await tx.auditLog.create({data:{actorId:a.id,actorName:a.name,actorRole:a.role,action:'accounting.opening.'+dto.decision,entityType:'opening_balance_review',entityId:id,detail:'Independent supplied-evidence review; no certification or posting'}});
 return {scope,authorization:'not_authorized',id,status:dto.decision};
 },opts);}catch(e){conflict(e);}}
}
