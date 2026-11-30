import {BadRequestException,Body,Controller,HttpCode,Post,UseGuards} from '@nestjs/common';
import {ArrayMaxSize,IsArray,IsIn,IsInt,IsString,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
import {Type} from 'class-transformer';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {matchStatement} from './statement-match';
class StatementRowDto {
 @IsString() @MinLength(1) @MaxLength(100) id:string;
 @IsString() @MinLength(1) @MaxLength(150) reference:string;
 @Matches(/^\d{4}-\d{2}-\d{2}$/) date:string;
 @IsIn(['in','out']) direction:'in'|'out';
 @IsInt() @Min(1) @Max(2147483647) amountP:number;
}
class StatementComparisonDto {
 @IsArray() @ArrayMaxSize(1000) @ValidateNested({each:true}) @Type(()=>StatementRowDto) book:StatementRowDto[];
 @IsArray() @ArrayMaxSize(1000) @ValidateNested({each:true}) @Type(()=>StatementRowDto) statement:StatementRowDto[];
}
@Controller('reconciliation') @UseGuards(JwtAuthGuard,RolesGuard)
export class StatementMatchController {
 @Post('compare') @HttpCode(200) @Roles('admin','accountant')
 compare(@Body() dto:StatementComparisonDto){try{return matchStatement(dto.book,dto.statement);}catch{throw new BadRequestException('Invalid statement evidence rows');}}
}
