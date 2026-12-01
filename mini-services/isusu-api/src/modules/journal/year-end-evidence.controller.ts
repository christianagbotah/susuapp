import {BadRequestException,Controller,Get,Header,Query,UseGuards} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {catalogVersion} from './account-catalog';
import {completedPeriod,MAX_CLOSE_ENTRIES,type CloseEntry} from './period-close';
import {yearEndEvidence} from './year-end-evidence';
@Controller('journal/year-end-evidence') @UseGuards(JwtAuthGuard,RolesGuard) @Roles('accountant','admin','compliance_officer')
export class YearEndEvidenceController{
 @Get() @Header('Cache-Control','no-store')
 async report(@Query('year') year:string){try{if(!/^20\d{2}$/.test(year))throw Error();const now=new Date(),{cutoff}=completedPeriod(year+'-12',now);
 return await prisma.$transaction(async tx=>{
 const where={date:{lt:cutoff}},count=await tx.journalEntry.count({where});if(count>MAX_CLOSE_ENTRIES)throw Error('Complete history limit');const entries:CloseEntry[]=[];let after:string|undefined;
 const page=(take:number)=>tx.journalEntry.findMany({where,orderBy:{id:'asc'},...(after?{cursor:{id:after},skip:1}:{}),take,select:{id:true,date:true,entryNo:true,memo:true,source:true,postedBy:true,postedByUserId:true,lines:{take:101,select:{id:true,account:true,debitP:true,creditP:true,memo:true}}}});
 while(entries.length<count){const size=Math.min(count-entries.length,250),rows=await page(size);if(rows.length!==size)throw Error();entries.push(...rows);after=rows[rows.length-1].id;}
 if((await page(1)).length)throw Error();
 const closures=await tx.accountingPeriodClose.findMany({where:{period:{startsWith:year+'-'},status:'closed'},take:25});if(closures.length>24)throw Error();
 const catalog=await tx.accountCatalogReview.findFirst({where:{version:catalogVersion},orderBy:{revision:'desc'}});
 const opening=await tx.openingBalanceReview.findFirst({where:{day:year+'-01-01',status:'reviewed'},orderBy:{createdAt:'desc'}});
 return yearEndEvidence(year,entries,closures,catalog,opening,now);
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:15000});
 }catch{throw new BadRequestException('Complete year-end evidence unavailable; choose a completed calendar year with supported history');}}
}
