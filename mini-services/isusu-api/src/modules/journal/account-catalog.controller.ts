import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {IsIn,IsOptional,IsString,MaxLength,MinLength} from 'class-validator';
import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {accountCatalog,catalogVersion} from './account-catalog';
class ProposalDto {@IsString() @MinLength(5) @MaxLength(500) note:string;@IsOptional() @IsString() @MaxLength(100) supersedesId?:string;}
class DecisionDto {@IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';@IsString() @MinLength(5) @MaxLength(500) note:string;}
const snapshot=()=>JSON.stringify({version:catalogVersion,accounts:accountCatalog});
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
function noteText(value:string){const note=value.trim();if(note.length<5)throw new BadRequestException('A substantive note is required');return note;}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Catalog changed; reload before retrying');throw e;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,id:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'account_catalog_review',entityId:id,detail:'Catalog review evidence only; no financial authority'}});}
@Controller('accounting/catalog') @UseGuards(JwtAuthGuard,RolesGuard)
export class AccountCatalogController {
 @Get() @Roles('admin','accountant','compliance_officer')
 list(){return {version:catalogVersion,status:'proposed_not_approved',authorization:'not_authorized',accounts:accountCatalog,limitations:['No opening balances, bank/provider subaccounts or posting authority.','Account names and codes require independent commercial accounting acceptance. Legacy names are references only; historical journals are not rewritten.','Member savings and wallet balances are liabilities, not revenue.']};}
 @Get('reviews') @Roles('admin','accountant','compliance_officer')
 async reviews(){const rows=await prisma.accountCatalogReview.findMany({orderBy:[{createdAt:'desc'},{revision:'desc'}],take:501});if(rows.length>500)throw new BadRequestException('Catalog history exceeds supported size');if(rows.some(r=>hash(r.snapshotJson)!==r.snapshotHash))throw new ConflictException('Catalog review evidence integrity failed');return rows.map(({snapshotJson,...r})=>({...r,snapshot:JSON.parse(snapshotJson),matchesCurrentCatalog:r.snapshotHash===hash(snapshot()),authorization:'not_authorized'}));}
 @Post('reviews') @Roles('admin')
 async prepare(@CurrentUser() user:JwtPayload,@Body() dto:ProposalDto){const note=noteText(dto.note);try{return await prisma.$transaction(async tx=>{const latest=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});if(latest?(latest.status!=='rejected'||latest.id!==dto.supersedesId):!!dto.supersedesId)throw new ConflictException('Only latest rejected proposal may be replaced');const snapshotJson=snapshot();const r=await tx.accountCatalogReview.create({data:{version:catalogVersion,revision:(latest?.revision??0)+1,supersedesId:latest?.id,snapshotJson,snapshotHash:hash(snapshotJson),preparedBy:user.sub,preparationNote:note}});await audit(tx,user,'accounting.catalog.prepare',r.id);return {id:r.id,revision:r.revision,status:r.status,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}}
 @Post('reviews/:id/decision') @HttpCode(200) @Roles('accountant')
 async review(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:DecisionDto){const note=noteText(dto.note);try{return await prisma.$transaction(async tx=>{const r=await tx.accountCatalogReview.findUnique({where:{id}});if(!r)throw new NotFoundException('Catalog review not found');if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');if(r.status!=='draft')throw new ConflictException('Catalog already reviewed');if(dto.decision==='reviewed'&&(r.snapshotHash!==hash(r.snapshotJson)||r.snapshotHash!==hash(snapshot())))throw new ConflictException('Catalog snapshot changed; reject and prepare current version');const changed=await tx.accountCatalogReview.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:note}});if(changed.count!==1)throw new ConflictException('Catalog changed during review');await audit(tx,user,'accounting.catalog.review',id);return {id,status:dto.decision,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}}
}
