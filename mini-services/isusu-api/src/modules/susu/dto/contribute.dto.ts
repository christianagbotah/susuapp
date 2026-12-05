import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsNumber, IsOptional, MinLength, IsString, IsUUID, Max, Min, IsArray, ArrayMinSize, ArrayMaxSize, MaxLength } from 'class-validator';

export class ContributeDto {
  @ApiProperty({ example: 'grp-001' })
  @IsString()
  groupId: string;

  @ApiProperty({ example: 500, minimum: 1 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(21474836.47)
  amount: number;

  @ApiProperty({ enum: ['self', 'agent'], default: 'self', required: false })
  @IsIn(['self'])
  collectedBy: 'self' = 'self';

  @IsUUID('4')
  requestId: string;
}

export class PayoutReadinessDto {
  @IsString() @MaxLength(100) groupId: string;
  @IsString() @MaxLength(100) beneficiaryId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(366) @IsString({each:true}) @MaxLength(10,{each:true}) periods: string[];
}

export class CyclePlanDto {
 @IsString() @MaxLength(100) groupId:string;
 @IsArray() @ArrayMinSize(2) @ArrayMaxSize(100) @IsString({each:true}) @MaxLength(100,{each:true}) order:string[];
 @IsString() @MaxLength(10) firstPeriod:string;
 @IsInt() @Min(1) @Max(366) periodsPerRound:number;
}

export class SaveCyclePlanDto extends CyclePlanDto {
 @IsOptional() @IsString() @MaxLength(100) supersedesId?:string;
 @IsOptional() @IsString() @MinLength(5) @MaxLength(500) correctionReason?:string;
}
export class ReviewCyclePlanDto {
 @IsIn(['reviewed','rejected']) decision:'reviewed'|'rejected';
 @IsString() @MinLength(5) @MaxLength(500) note:string;
}

export class AuthorizeCycleScheduleDto {
 @IsString() @MinLength(5) @MaxLength(500) note:string;
}

export class PreparePayoutDto {
 @IsString() @MaxLength(100) groupId:string;
 @IsString() @MinLength(5) @MaxLength(500) note:string;
 @IsOptional() @IsString() @MaxLength(100) supersedesId?:string;
}
