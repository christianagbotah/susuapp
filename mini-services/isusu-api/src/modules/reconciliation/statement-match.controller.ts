import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,HttpCode,NotFoundException,Param,Post,UseGuards} from '@nestjs/common';
import {ArrayMaxSize,IsArray,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
import {Type} from 'class-transformer';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {matchStatement,compareBalanceEvidence} from './statement-match';
class StatementRowDto {
 @IsString() @MinLength(1) @MaxLength(100) id:string;
 @IsString() @MinLength(1) @MaxLength(150) reference:string;
 @Matches(/^\d{4}-\d{2}-\d{2}$/) date:string;
 @IsIn(['in','out']) direction:'in'|'out';
 @IsInt() @Min(1) @Max(2147483647) amountP:number;
}
class BalanceEvidenceDto {
 @IsInt() @Min(-2147483647) @Max(2147483647) openingP:number;
 @IsInt() @Min(-2147483647) @Max(2147483647) closingP:number;
}
class StatementComparisonDto {
 @IsOptional() @ValidateNested() @Type(()=>BalanceEvidenceDto) bookBalance?:BalanceEvidenceDto;
 @IsOptional() @ValidateNested() @Type(()=>BalanceEvidenceDto) statementBalance?:BalanceEvidenceDto;
 @IsArray() @ArrayMaxSize(1000) @ValidateNested({each:true}) @Type(()=>StatementRowDto) book:StatementRowDto[];
 @IsArray() @ArrayMaxSize(1000) @ValidateNested({each:true}) @Type(()=>StatementRowDto) statement:StatementRowDto[];
}
class SaveComparisonDto extends StatementComparisonDto {
 @IsUUID('4') requestId:string;
 @IsString() @MinLength(2) @MaxLength(100) sourceLabel:string;
 @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) period:string;
 @IsString() @MinLength(5) @MaxLength(500) note:string;
}
class ComparisonDecisionDto {
 @IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';
 @IsString() @MinLength(5) @MaxLength(500) note:string;
}
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
function evidence(dto:StatementComparisonDto,period:string){
 if(!dto.bookBalance||!dto.statementBalance||!dto.book.length||!dto.statement.length||[...dto.book,...dto.statement].some(r=>!r.date.startsWith(period+'-')))throw new Error('Complete period and balance evidence required');
 const rows=(r:StatementRowDto[])=>r.map(x=>({id:x.id,reference:x.reference,date:x.date,direction:x.direction,amountP:x.amountP})).sort((a,b)=>a.id.localeCompare(b.id));
 const book=rows(dto.book),statement=rows(dto.statement),bookBalance={openingP:dto.bookBalance.openingP,closingP:dto.bookBalance.closingP},statementBalance={openingP:dto.statementBalance.openingP,closingP:dto.statementBalance.closingP};
 return {book,statement,bookBalance,statementBalance,report:compareBalanceEvidence(book,statement,bookBalance,statementBalance)};
}
function noteText(note:string){const v=note.trim();if(v.length<5)throw new BadRequestException('Substantive note required');return v;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,id:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'statement_comparison_review',entityId:id,detail:'Supplied comparison evidence only; no financial posting'}});}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Comparison record changed; refresh and retry');throw e;}
@Controller('reconciliation') @UseGuards(JwtAuthGuard,RolesGuard)
export class StatementMatchController {
 @Post('compare') @HttpCode(200) @Roles('admin','accountant')
 compare(@Body() dto:StatementComparisonDto){try{if(dto.bookBalance||dto.statementBalance){if(!dto.bookBalance||!dto.statementBalance)throw new Error('Both balance sources required');return compareBalanceEvidence(dto.book,dto.statement,dto.bookBalance,dto.statementBalance);}return matchStatement(dto.book,dto.statement);}catch{throw new BadRequestException('Invalid statement evidence rows');}}
 @Get('reviews') @Roles('admin','accountant')
 async list(){const rows=await prisma.statementComparisonReview.findMany({orderBy:{createdAt:'desc'},take:100});return rows.map(({evidenceJson,...r})=>({...r,authorization:'not_authorized'}));}
 @Get('reviews/:id') @Roles('admin','accountant')
 async detail(@Param('id') id:string){const r=await prisma.statementComparisonReview.findUnique({where:{id}});if(!r)throw new NotFoundException('Comparison not found');const {evidenceJson,...row}=r;if(hash(evidenceJson)!==r.evidenceHash)throw new ConflictException('Comparison evidence integrity failed');return {...row,evidence:JSON.parse(evidenceJson),authorization:'not_authorized'};}
 @Post('reviews') @Roles('admin')
 async save(@CurrentUser() user:JwtPayload,@Body() dto:SaveComparisonDto){
  const preparationNote=noteText(dto.note),sourceLabel=dto.sourceLabel.trim();if(sourceLabel.length<2)throw new BadRequestException('Source label required');let evidenceJson:string;try{evidenceJson=JSON.stringify(evidence(dto,dto.period));}catch{throw new BadRequestException('Complete valid same-period evidence and both balances required');}
  const evidenceHash=hash(evidenceJson);
  try{return await prisma.$transaction(async tx=>{const old=await tx.statementComparisonReview.findUnique({where:{requestId:dto.requestId}});if(old){if(old.preparedBy!==user.sub||old.evidenceHash!==evidenceHash||old.sourceLabel!==sourceLabel||old.period!==dto.period||old.preparationNote!==preparationNote)throw new ConflictException('Request already used with different evidence');return {id:old.id,status:old.status,replayed:true,authorization:'not_authorized'};}const r=await tx.statementComparisonReview.create({data:{requestId:dto.requestId,sourceLabel,period:dto.period,evidenceJson,evidenceHash,preparedBy:user.sub,preparationNote}});await audit(tx,user,'reconciliation.comparison.prepare',r.id);return {id:r.id,status:r.status,replayed:false,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}
 }
 @Post('reviews/:id/decision') @HttpCode(200) @Roles('accountant')
 async review(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:ComparisonDecisionDto){const note=noteText(dto.note);try{return await prisma.$transaction(async tx=>{const r=await tx.statementComparisonReview.findUnique({where:{id}});if(!r)throw new NotFoundException('Comparison not found');if(r.preparedBy===user.sub)throw new ForbiddenException('Independent reviewer required');if(r.status!=='draft')throw new ConflictException('Comparison already reviewed');if(dto.decision==='reviewed'){try{const saved=JSON.parse(r.evidenceJson);if(hash(r.evidenceJson)!==r.evidenceHash||JSON.stringify(evidence(saved,r.period))!==r.evidenceJson)throw new Error('Evidence changed');}catch{throw new ConflictException('Comparison evidence requires reconciliation');}}const changed=await tx.statementComparisonReview.updateMany({where:{id,status:'draft'},data:{status:dto.decision,reviewedBy:user.sub,reviewedAt:new Date(),reviewNote:note}});if(changed.count!==1)throw new ConflictException('Comparison review changed');await audit(tx,user,'reconciliation.comparison.review',id);return {id,status:dto.decision,authorization:'not_authorized'};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}}

}
