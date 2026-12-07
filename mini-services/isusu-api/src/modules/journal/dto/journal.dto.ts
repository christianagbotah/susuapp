import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize, ArrayMaxSize, IsArray, IsNumber, IsOptional, IsString, Min, MinLength, MaxLength, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class JournalLineInputDto {
  @ApiProperty({ example: '1010 Cash on Hand — Teller Chest', description: 'Chart-of-accounts line: "<code> <name>"' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  account: string;

  @ApiProperty({ example: 500, required: false })
  @IsOptional()
  @IsNumber({maxDecimalPlaces: 2})
  @Min(0)
  debit?: number;

  @ApiProperty({ example: 0, required: false })
  @IsOptional()
  @IsNumber({maxDecimalPlaces: 2})
  @Min(0)
  credit?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  memo?: string;
}

export class PostJournalDto {
  @ApiProperty({ example: 'Cash deposit — daily banking' })
  @IsString()
  @MinLength(3)
  @MaxLength(480)
  memo: string;

  @ApiProperty({ required: false, description: 'Free-form source tag; defaults to "manual"' })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiProperty({ type: [JournalLineInputDto], description: 'At least one debit and one credit line — debits must equal credits' })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => JournalLineInputDto)
  lines: JournalLineInputDto[];
}
