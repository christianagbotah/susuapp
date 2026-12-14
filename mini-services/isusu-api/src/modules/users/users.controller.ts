import {BadRequestException,Body,Controller,Get,Header,Post,Query,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiOperation,ApiTags} from '@nestjs/swagger';
import {Prisma} from '@prisma/client';
import {ConfigService} from '@nestjs/config';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import type {JwtPayload} from '../../data/types';
import {enrollPilotMember,pilotEnrollmentMode} from './pilot-enrollment';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
const directoryRoles=new Set(['customer','agent','treasurer','admin','loan_officer','branch_manager','accountant','teller','field_supervisor','compliance_officer']);
const select={id:true,name:true,role:true,branch:true,memberSince:true,kycLevel:true} as const;
@ApiTags('Users') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard) @Controller('users')
export class UsersController {
 constructor(private readonly config:ConfigService){}
 @Get('pilot-enrollment') @Header('Cache-Control','no-store') @Roles('admin')
 enrollmentStatus(){return {enabled:pilotEnrollmentMode(process.env)!==null,scope:'internal_pilot_only',financialActivation:'disabled'};}
 @Post('pilot-enrollment') @Header('Cache-Control','no-store') @Roles('admin')
 enroll(@CurrentUser() actor:JwtPayload,@Body() raw:unknown){return enrollPilotMember(actor,raw,this.config.get<string>('jwtSecret')??'');}
 @Get() @Header('Cache-Control','no-store') @Roles('admin')
 @ApiOperation({summary:'Bounded minimal account directory (administrator only); recorded KYC labels not certified'})
 async list(@Query('limit') raw?:string){
  const snapshot=await this.directory(raw);return snapshot.rows;
 }
 @Get('directory') @Header('Cache-Control','no-store') @Roles('admin')
 async directory(@Query('limit') raw?:string,@Query('role') role?:string){
  if(role!==undefined&&(typeof role!=='string'||!directoryRoles.has(role)))throw new BadRequestException('Unsupported directory role');
  if(raw!==undefined&&(typeof raw!=='string'||!/^([1-9]\d{0,2})$/.test(raw)||Number(raw)>200))throw new BadRequestException('Directory limit must be an integer from 1 to 200');
  const limit=raw===undefined?200:Number(raw);
  return prisma.$transaction(async tx=>{const asOf=new Date(),rows=await tx.user.findMany({where:{createdAt:{lte:asOf},...(role===undefined?{}:{role})},select,orderBy:[{createdAt:'desc'},{id:'desc'}],take:limit+1});return {scope:'recorded_account_directory_only',asOf:asOf.toISOString(),limit,...(role===undefined?{}:{role}),hasMore:rows.length>limit,rows:rows.slice(0,limit)};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}
