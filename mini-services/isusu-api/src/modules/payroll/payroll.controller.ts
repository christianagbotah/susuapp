import {BadRequestException, Controller, Get, Query, UseGuards} from '@nestjs/common';
import {ApiBearerAuth, ApiTags, ApiOperation} from '@nestjs/swagger';
import {IsInt, Matches, Max, Min} from 'class-validator';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {regularPayroll} from './payroll-calculation';
class DraftPayrollQuery {
 @Matches(/^2026-(09|10|11|12)$/) period:string;
 @IsInt() @Min(0) @Max(2147483647) basicP:number;
 @IsInt() @Min(0) @Max(2147483647) cashAllowancesP:number;
}
@ApiTags('Payroll') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll')
export class PayrollController {
 @Get('draft-calculation') @Roles('admin','accountant')
 @ApiOperation({summary:'Draft regular resident monthly salary estimate; no payment or approval'})
 calculate(@Query() query:DraftPayrollQuery){
   try{return regularPayroll(query);}catch{throw new BadRequestException('Payroll inputs or period require statutory review');}
 }
}
