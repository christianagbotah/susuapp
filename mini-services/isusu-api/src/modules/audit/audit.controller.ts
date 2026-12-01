import { Controller, Get, Header, Query, UseGuards, BadRequestException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditService } from '../../data/audit.service';
import {prisma} from '../../data/persistence';
import {Prisma} from '@prisma/client';
import {controlReviewSummary} from './control-review-summary';

@ApiTags('Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('control-review-summary') @Header('Cache-Control','no-store') @Roles('admin','compliance_officer')
  async reviewSummary(){try{return await prisma.$transaction(async tx=>{
    const asOf=new Date();
    const cash=await tx.cashCollection.groupBy({by:['state'],_count:{_all:true}});
    const intake=await tx.cashIntakeReconciliation.groupBy({by:['status'],_count:{_all:true}});
    const custody=await tx.cashCustodyEvidence.groupBy({by:['status'],_count:{_all:true}});
    const opening=await tx.openingBalanceReview.groupBy({by:['status'],_count:{_all:true}});
    const statements=await tx.statementComparisonReview.groupBy({by:['status'],_count:{_all:true}});
    const periods=await tx.accountingPeriodClose.groupBy({by:['status'],_count:{_all:true}});
    const catalog=await tx.accountCatalogReview.groupBy({by:['status'],_count:{_all:true}});
    const map=(rows:{status:string;_count:{_all:number}}[])=>rows.map(r=>({state:r.status,count:r._count._all}));
    return controlReviewSummary({cashCollections:cash.map(r=>({state:r.state,count:r._count._all})),cashIntake:map(intake),cashCustody:map(custody),openingBalances:map(opening),statementComparisons:map(statements),periodClosures:map(periods),accountCatalog:map(catalog)},asOf);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new BadRequestException('Complete review-count snapshot unavailable');}}

  @Get()
  @Roles('admin', 'compliance_officer')
  @ApiOperation({ summary: 'Audit trail — every money movement and state change, server-recorded' })
  @ApiQuery({ name: 'limit', required: false })
  list(@Query('limit') limit?: string) {
    return this.audit.list(limit ? parseInt(limit, 10) : 100);
  }
}
