import type {JwtPayload} from '../../data/types';
import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { LoansService } from './loans.service';
import {
  RepaymentCorrectionPrepareDto,LoanResolutionPrepareDto,LoanResolutionDecisionDto,ExternalPayoutPrepareDto, ExternalPayoutDecisionDto, ImpairmentPreviewDto, AffordabilityDto, AdvanceLoanDto, AppraiseLoanDto, ApplyLoanDto, BmDecisionDto, DisburseLoanDto, ReviewLoanDto, RepayLoanDto, QuoteLoanDto,
} from './dto/loan.dto';

@ApiTags('Loans')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('loans')
export class LoansController {
  constructor(private readonly loans: LoansService) {}

  @Get()
  @ApiOperation({ summary: 'List loans (customers see their own; admin/accountant/compliance see all)' })
  list(@CurrentUser() user: { sub: string; role: string }) {
    return this.loans.listFor(user as never);
  }

  @Get('quote-preview')
  @Roles('customer')
  @ApiOperation({summary:'Read-only indicative quotation from the same calculation as the loan application'})
  quotePreview(@Query() dto:QuoteLoanDto){return this.loans.previewQuote(dto);}

  @Get('portfolio-monitoring') @Header('Cache-Control','no-store') @Roles('admin','accountant','compliance_officer')
  portfolioMonitoring(){return this.loans.portfolioMonitoring();}

  @Post('impairment-preview') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('admin','accountant')
  impairmentPreview(@Body() dto:ImpairmentPreviewDto){return this.loans.impairmentPreview(dto);}

  @Get('pipeline')
  @Roles('loan_officer', 'branch_manager', 'admin')
  @ApiOperation({ summary: 'Officer pipeline — applications, appraisals and BM decisions' })
  pipeline(@CurrentUser() user:{sub:string;role:string}) {
    return this.loans.pipeline(user as never);
  }

  @Get('approval-queue') @Header('Cache-Control','no-store') @Roles('branch_manager','admin')
  approvalQueue(@CurrentUser() user:{sub:string;role:string}){return this.loans.approvalQueue(user as never);}

  @Get(':id/schedule')
  @ApiOperation({summary:'Contractual installment schedule and repayment receipts; legacy exceptions are explicit'})
  schedule(@CurrentUser() user:{sub:string;role:string},@Param('id') id:string) {
    return this.loans.scheduleFor(id,user as never);
  }

  @Post('apply')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit a loan application for review' })
  apply(@CurrentUser() user: { sub: string; name: string; phone: string; role: string }, @Body() dto: ApplyLoanDto) {
    return this.loans.apply(user as never, dto);
  }

  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @Roles('admin')
  @ApiOperation({ summary: 'Approve or reject a loan (admin only)' })
  review(@CurrentUser() user: { sub: string; name: string; role: string }, @Param('id') id: string, @Body() dto: ReviewLoanDto) {
    return this.loans.review(id, user as never, dto);
  }


  @Get(':id/repayment-correction-reviews') @Header('Cache-Control','no-store') @Roles('admin','accountant')
  repaymentCorrectionReviews(@Param('id') id:string){return this.loans.repaymentCorrectionReviews(id);}
  @Post(':id/repayment-correction-reviews') @Header('Cache-Control','no-store') @Roles('admin')
  prepareRepaymentCorrection(@Param('id') id:string,@CurrentUser() u:JwtPayload,@Body() dto:RepaymentCorrectionPrepareDto){return this.loans.prepareRepaymentCorrection(id,u,dto);}
  @Post(':id/repayment-correction-reviews/:reviewId/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
  decideRepaymentCorrection(@Param('id') id:string,@Param('reviewId') reviewId:string,@CurrentUser() u:JwtPayload,@Body() dto:LoanResolutionDecisionDto){return this.loans.decideRepaymentCorrection(id,reviewId,u,dto);}

  @Post(':id/repayment-correction-reviews/:reviewId/post') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
  postRepaymentCorrection(@Param('id') id:string,@Param('reviewId') reviewId:string,@CurrentUser() u:JwtPayload){return this.loans.postRepaymentCorrection(id,reviewId,u);}

  @Get(':id/resolution-reviews') @Header('Cache-Control','no-store') @Roles('admin','accountant')
  resolutionReviews(@Param('id') id:string){return this.loans.loanResolutionReviews(id);}
  @Post(':id/resolution-reviews') @Header('Cache-Control','no-store') @Roles('admin')
  prepareResolution(@Param('id') id:string,@CurrentUser() u:JwtPayload,@Body() dto:LoanResolutionPrepareDto){return this.loans.prepareLoanResolution(id,u,dto);}
  @Post(':id/resolution-reviews/:reviewId/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
  decideResolution(@Param('id') id:string,@Param('reviewId') reviewId:string,@CurrentUser() u:JwtPayload,@Body() dto:LoanResolutionDecisionDto){return this.loans.decideLoanResolution(id,reviewId,u,dto);}

  @Get(':id/external-payout-reviews') @Header('Cache-Control','no-store') @Roles('admin','accountant')
  externalPayoutReviews(@Param('id') id:string){return this.loans.externalPayoutReviews(id);}
  @Post(':id/external-payout-reviews') @Header('Cache-Control','no-store') @Roles('admin')
  prepareExternalPayout(@Param('id') id:string,@CurrentUser() user:JwtPayload,@Body() dto:ExternalPayoutPrepareDto){return this.loans.prepareExternalPayoutReview(id,user,dto);}
  @Post(':id/external-payout-reviews/:reviewId/decision') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('accountant')
  decideExternalPayout(@Param('id') id:string,@Param('reviewId') reviewId:string,@CurrentUser() user:JwtPayload,@Body() dto:ExternalPayoutDecisionDto){return this.loans.decideExternalPayoutReview(id,reviewId,user,dto.decision);}

  @Post(':id/disburse')
  @HttpCode(HttpStatus.OK)
  @Roles('admin')
  @ApiOperation({ summary: 'Disburse an approved loan — credits the wallet, posts the journal, writes audit' })
  disburse(@CurrentUser() user: { sub: string; name: string; role: string }, @Param('id') id: string, @Body() dto: DisburseLoanDto) {
    return this.loans.disburse(id, user as never, dto);
  }

  @Get(':id/repayments/:requestId') @Header('Cache-Control','no-store') @Roles('customer')
  repaymentReceipt(@CurrentUser() user:{sub:string;role:string},@Param('id') id:string,@Param('requestId',new ParseUUIDPipe({version:'4'})) requestId:string){return this.loans.repaymentReceipt(id,requestId,user as never);}

  @Post(':id/repay-wallet')
  @HttpCode(HttpStatus.OK)
  @Roles('customer')
  @ApiOperation({ summary: 'Repay own loan from available internal wallet balance' })
  repay(@CurrentUser() user: {sub:string;name:string;role:string}, @Param('id') id: string, @Body() dto: RepayLoanDto) {
    return this.loans.repayWallet(id,user as never,dto);
  }

  @Post(':id/payoff-wallet')
  @HttpCode(HttpStatus.OK) @Header('Cache-Control','no-store') @Roles('customer')
  @ApiOperation({summary:'Settle the entire current contractual balance from own internal wallet; no rebate or extra fee'})
  payoff(@CurrentUser() user:JwtPayload,@Param('id') id:string,@Body() dto:RepayLoanDto){return this.loans.repayWallet(id,user,dto,true);}

  @Post(':id/advance')
  @HttpCode(HttpStatus.OK)
  @Roles('loan_officer')
  @ApiOperation({ summary: 'Advance the pipeline stage (officer only)' })
  advance(@CurrentUser() user: { sub: string; name: string; role: string }, @Param('id') id: string, @Body() dto: AdvanceLoanDto) {
    return this.loans.advance(id, user as never, dto.stage);
  }

  @Post(':id/affordability-preview') @HttpCode(200) @Header('Cache-Control','no-store') @Roles('loan_officer','branch_manager')
  affordability(@CurrentUser() user:{sub:string;role:string},@Param('id') id:string,@Body() dto:AffordabilityDto){return this.loans.affordability(id,user as never,dto);}

  @Post(':id/appraise')
  @HttpCode(HttpStatus.OK)
  @Roles('loan_officer')
  @ApiOperation({ summary: 'Record the 5C appraisal (officer only)' })
  appraise(@CurrentUser() user: { sub: string; name: string; role: string }, @Param('id') id: string, @Body() dto: AppraiseLoanDto) {
    return this.loans.appraise(id, user as never, dto);
  }

  @Post(':id/bm-decision')
  @HttpCode(HttpStatus.OK)
  @Roles('branch_manager')
  @ApiOperation({ summary: 'Branch-manager decision on the approval request' })
  bmDecision(@CurrentUser() user: { sub: string; name: string; role: string }, @Param('id') id: string, @Body() dto: BmDecisionDto) {
    return this.loans.bmDecision(id, user as never, dto);
  }
}
