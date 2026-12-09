import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, ArrayMaxSize, IsArray, Matches, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min, MinLength, MaxLength, IsUUID } from 'class-validator';

export class QuoteLoanDto {
  @IsString() @MinLength(1) @MaxLength(100) productId: string;
  @IsNumber({maxDecimalPlaces:2}) @Min(50) @Max(21474836.47) amount: number;
  @IsInt() @Min(1) @Max(36) term: number;
}

export class ApplyLoanDto {
  @ApiProperty({ enum: ['business', 'personal', 'education', 'emergency', 'susu-backed'] })
  @IsIn(['business', 'personal', 'education', 'emergency', 'susu-backed'])
  type: string;

  @ApiProperty({ example: 'lp-001', description: 'Loan product id from the catalog', required: false })
  @IsOptional()
  @IsString()
  productId?: string;

  @ApiProperty({ example: 5000, minimum: 50 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(50)
  amount: number;

  @ApiProperty({ example: 'Expand shop inventory' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  purpose: string;

  @ApiProperty({ example: 6, minimum: 1, maximum: 36 })
  @IsInt()
  @Min(1)
  @Max(36)
  termMonths: number;

  @ApiProperty({ enum: ['momo', 'mtn', 'telecel', 'at', 'vodafone', 'bank'], required: false })
  @IsOptional()
  @IsIn(['momo', 'mtn', 'telecel', 'at', 'bank'])
  disbursementMethod?: 'momo' | 'mtn' | 'telecel' | 'at' | 'bank';

  @ApiProperty({ example: '0241234567', required: false })
  @IsOptional()
  @IsString()
  disbursementPhone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  guarantorName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  guarantorPhone?: string;
}

export class ReviewLoanDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  action: 'approve' | 'reject';

  @ApiProperty({ example: 'Insufficient susu history', required: false })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class DisburseLoanDto {
  @ApiProperty({ enum: ['wallet', 'momo', 'bank'] })
  @IsIn(['wallet', 'momo', 'bank'])
  method: 'wallet' | 'momo' | 'bank';

  @ApiProperty({ example: '0241234567', required: false })
  @IsOptional()
  @IsString()
  number?: string;
}

export class AdvanceLoanDto {
  @ApiProperty({ enum: ['documents_pending', 'field_visit', 'appraisal', 'recommended'] })
  @IsIn(['documents_pending', 'field_visit', 'appraisal', 'recommended'])
  stage: string;
}

export class AppraiseLoanDto {
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) character: number;
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) capacity: number;
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) capital: number;
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) collateral: number;
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) conditions: number;
  @ApiProperty({ required: false }) @IsOptional() @IsString() fieldVisitDate?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(200) businessLocation?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @ApiProperty({ enum: ['approve', 'reject', 'reduce_amount'] })
  @IsIn(['approve', 'reject', 'reduce_amount'])
  recommendation: 'approve' | 'reject' | 'reduce_amount';
  @ApiProperty({ required: false }) @IsOptional() @IsNumber({maxDecimalPlaces:2}) @Min(0) @Max(21474836.47) recommendedAmount?: number;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(4000) aiRationale?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(16000) aiFlags?: string;
}

export class BmDecisionDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  decision: 'approve' | 'reject';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class RepayLoanDto {
  @IsNumber({maxDecimalPlaces:2}) @Min(0.01) @Max(21474836.47) amount: number;
  @IsUUID('4') requestId: string;
}

export class AffordabilityDto {
 @IsInt() @Min(1) @Max(2147483647) incomeP:number;
 @IsInt() @Min(0) @Max(2147483647) essentialP:number;
 @IsInt() @Min(0) @Max(2147483647) existingDebtP:number;
 @IsInt() @Min(0) @Max(2147483647) reserveP:number;
}

export class ImpairmentPreviewDto {
 @Matches(/^[a-f0-9]{64}$/) evidenceFingerprint:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) asOf:string;
 @IsArray() @ArrayMinSize(5) @ArrayMaxSize(5) @IsInt({each:true}) @Min(0,{each:true}) @Max(10000,{each:true}) ratesBps:number[];
 @IsString() @MinLength(10) @MaxLength(500) rationale:string;
}

export class ExternalPayoutPrepareDto {
 @IsString() @Matches(/^[A-Za-z0-9_-]{16,128}$/) requestId:string;
 @IsIn(['momo','bank']) channel:'momo'|'bank';
}
export class ExternalPayoutDecisionDto {
 @IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';
}

export class LoanResolutionPrepareDto {
 @IsUUID('4') requestId:string;
 @IsIn(['negotiated_settlement','write_off']) kind:'negotiated_settlement'|'write_off';
 @IsInt() @Min(0) @Max(2147483647) recoveryP:number;
 @Matches(/^[a-f0-9]{64}$/) sourceHash:string;
 @IsString() @MinLength(10) @MaxLength(500) note:string;
}
export class LoanResolutionDecisionDto {
 @IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';
 @IsString() @MinLength(10) @MaxLength(500) note:string;
}

export class RepaymentCorrectionPrepareDto {
 @IsUUID('4') requestId:string;
 @Matches(/^[a-f0-9]{64}$/) sourceHash:string;
 @IsString() @MinLength(1) @MaxLength(200) receiptId:string;
 @IsString() @MinLength(10) @MaxLength(500) note:string;
}
