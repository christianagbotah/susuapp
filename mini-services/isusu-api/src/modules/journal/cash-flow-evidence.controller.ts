import {BadRequestException,Body,ConflictException,Controller,Get,Header,HttpCode,Post,Query,UseGuards} from '@nestjs/common';
import {ArrayMaxSize,IsArray,IsIn,IsString,Matches,MaxLength,MinLength,ValidateNested} from 'class-validator';
import {Type} from 'class-transformer';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {catalogVersion} from './account-catalog';
import {completedPeriod,MAX_CLOSE_ENTRIES,type CloseEntry} from './period-close';
import {cashFlowEvidence,type CashClassification} from './cash-flow-evidence';
class ClassificationDto {@IsString() @MinLength(1) @MaxLength(200) entryNo:string;@IsIn(['operating','investing','financing']) category:CashClassification['category'];@IsString() @MinLength(5) @MaxLength(500) note:string;}
class PreviewDto {@Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) period:string;@Matches(/^[a-f0-9]{64}$/) journalHash:string;@IsString() @MaxLength(100) catalogReviewId:string;@IsArray() @ArrayMaxSize(1000) @ValidateNested({each:true}) @Type(()=>ClassificationDto) classifications:ClassificationDto[];}
async function read(period:string,assignments:CashClassification[]){
 const now=new Date(),{cutoff}=completedPeriod(period,now);
 return prisma.$transaction(async tx=>{
 const where={date:{lt:cutoff}},count=await tx.journalEntry.count({where});if(count>MAX_CLOSE_ENTRIES)throw Error('Complete history limit');
 const entries:CloseEntry[]=[];let after:string|undefined;
 const page=(take:number)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,entryNo:true,memo:true,source:true,postedBy:true,postedByUserId:true,lines:{take:101,select:{id:true,account:true,debitP:true,creditP:true,memo:true}}}});
 while(entries.length<count){const size=Math.min(count-entries.length,250),rows=await page(size);if(rows.length!==size)throw Error();entries.push(...rows);after=rows[rows.length-1].id;}
 if((await page(1)).length)throw Error();
 const catalog=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});
 return cashFlowEvidence(period,entries,catalog,assignments,now);
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:15000});
}
@Controller('journal/cash-flow-evidence') @UseGuards(JwtAuthGuard,RolesGuard) @Roles('accountant','admin','compliance_officer')
export class CashFlowEvidenceController{
 @Get() @Header('Cache-Control','no-store')
 async report(@Query('period') period:string){try{return await read(period,[]);}catch{throw new BadRequestException('Complete recorded cash-control history and reviewed chart required');}}
 @Post('classify') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant','admin')
 async classify(@Body() dto:PreviewDto){let r:Awaited<ReturnType<typeof read>>;try{r=await read(dto.period,dto.classifications);}catch{throw new BadRequestException('Valid complete cash-flow classification evidence required');}
 if(r.journalHash!==dto.journalHash||r.catalogReviewId!==dto.catalogReviewId)throw new ConflictException('Cash-flow evidence changed; reload before classifying');
 return r;
 }
}
