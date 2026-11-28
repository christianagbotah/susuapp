import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray, IsNumber, IsOptional, IsString, Min, MinLength, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class JournalLineInputDto {
  @ApiProperty({ example: '1010 Cash on Hand — Teller Chest', description: 'Chart-of-accounts line: "<code> <name>"' })
  @IsString()
  account: string;

  @ApiProperty({ example: 500, required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  debit?: number;

  @ApiProperty({ example: 0, required: false })
  @IsOptional()
  @IsNumber()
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
  memo: string;

  @ApiProperty({ required: false, description: 'Free-form source tag; defaults to "manual"' })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiProperty({ type: [JournalLineInputDto], description: 'At least one debit and one credit line — debits must equal credits' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JournalLineInputDto)
  lines: JournalLineInputDto[];
}
