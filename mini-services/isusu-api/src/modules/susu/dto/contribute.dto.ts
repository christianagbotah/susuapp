import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNumber, IsString, IsUUID, Max, Min, IsArray, ArrayMinSize, ArrayMaxSize, MaxLength } from 'class-validator';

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
