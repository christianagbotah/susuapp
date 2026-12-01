import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class TransferDto {
  @ApiProperty({ example: '0209876543' })
  @IsString()
  @MaxLength(30) recipientPhone: string;

  @IsUUID('4') requestId:string;

  // Optional only to permit receipt replay for legacy pending requests. New requests require a match.
  @IsOptional() @IsString() @MaxLength(120) expectedRecipientName?:string;

  @ApiProperty({ example: 200, minimum: 1 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1, { message: 'amount must be at least ₵1' })
  @Max(21474836.47) amount: number;

  @ApiProperty({ example: 'Lunch money', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200) note?: string;
}
