import {BadRequestException,Controller,Get,Header,Query,UseGuards} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {catalogVersion} from './account-catalog';
import {completedPeriod,MAX_CLOSE_ENTRIES,type CloseEntry} from './period-close';
import {statementEvidence} from './statement-evidence';
@Controller('journal/statement-evidence') @UseGuards(JwtAuthGuard,RolesGuard) @Roles('accountant','admin','compliance_officer')
export class StatementEvidenceController{
 @Get() @Header('Cache-Control','no-store')
 async report(@Query('period') period:string){try{
 const now=new Date(),{start,cutoff}=completedPeriod(period,now);
 return await prisma.$transaction(async tx=>{
 const where={date:{lt:cutoff}},count=await tx.journalEntry.count({where});if(count>MAX_CLOSE_ENTRIES)throw Error('Complete history exceeds supported limit');
 const entries:CloseEntry[]=[];let after:string|undefined;
 const read=(take:number)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,entryNo:true,memo:true,source:true,postedBy:true,postedByUserId:true,lines:{take:101,select:{id:true,account:true,debitP:true,creditP:true,memo:true}}}});
 while(entries.length<count){const size=Math.min(250,count-entries.length),page=await read(size);if(page.length!==size)throw Error('Incomplete snapshot');entries.push(...page);after=page[page.length-1].id;}
 if((await read(1)).length)throw Error('Changed snapshot');
 const catalog=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});
 const closure=await tx.accountingPeriodClose.findFirst({where:{period},orderBy:{revision:'desc'}});
 const openingReviews=await tx.openingBalanceReview.findMany({where:{day:start.toISOString().slice(0,10),status:'reviewed'},orderBy:{id:'asc'},take:2});
 return statementEvidence(period,entries,catalog,closure,now,openingReviews);
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:15000});
 }catch{throw new BadRequestException('Complete statement evidence unavailable; select a completed month with supported history');}}
}
