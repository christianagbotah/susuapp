import {BadRequestException,Body,ConflictException,Controller,Get,Post,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {IsInt,IsOptional,IsString,Matches,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
class SchemeDto {
 @IsString() @MinLength(2) @MaxLength(150) trusteeName:string;
 @IsString() @MinLength(2) @MaxLength(150) schemeName:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,79}$/) schemeReference:string;
}
class ElectionDto {
 @IsString() @MaxLength(100) staffId:string;
 @IsOptional() @IsString() @MaxLength(100) schemeId?:string;
 @IsOptional() @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,99}$/) memberReference?:string;
 @Matches(/^2026-(09|10|11|12)$/) effectiveMonth:string;
 @IsInt() @Min(0) @Max(2147483647) employeeP:number;
 @IsInt() @Min(0) @Max(2147483647) employerP:number;
 @IsString() @MinLength(5) @MaxLength(500) reason:string;
}
function conflict(e:unknown):never{if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code))throw new ConflictException('Registry changed; refresh before retrying');throw e;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,id:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'tier3_registry',entityId:id,detail:'Recorded proposal; no verified tax eligibility or payment authority; personal references excluded'}});}
@ApiTags('Voluntary pension registry') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll/tier3')
export class Tier3Controller {
 @Get() @Roles('admin','accountant')
 async list(){const [schemes,staff]=await Promise.all([prisma.tier3Scheme.findMany({orderBy:{schemeName:'asc'},take:501}),prisma.payrollStaff.findMany({orderBy:{staffCode:'asc'},take:501,select:{id:true,staffCode:true,name:true,tier3Elections:{orderBy:{effectiveMonth:'desc'},include:{scheme:true}}}})]);if(schemes.length>500||staff.length>500)throw new BadRequestException('Registry exceeds supported size');return {schemes,staff,status:'recorded_unverified',authorization:'not_authorized'};}
 @Post('schemes') @Roles('admin')
 async scheme(@CurrentUser() user:JwtPayload,@Body() dto:SchemeDto){
  const trusteeName=dto.trusteeName.trim(),schemeName=dto.schemeName.trim();if(trusteeName.length<2||schemeName.length<2)throw new BadRequestException('Valid scheme and trustee names required');
  try{return await prisma.$transaction(async tx=>{const row=await tx.tier3Scheme.create({data:{trusteeName,schemeName,schemeReference:dto.schemeReference.trim().toUpperCase()}});await audit(tx,user,'payroll.tier3.scheme.record',row.id);return row;});}catch(e){conflict(e);}
 }
 @Post('elections') @Roles('admin')
 async election(@CurrentUser() user:JwtPayload,@Body() dto:ElectionDto){
  const reason=dto.reason.trim(),enabled=dto.employeeP>0||dto.employerP>0,memberReference=dto.memberReference?.trim();
  if(reason.length<5||enabled&&(!dto.schemeId||!memberReference)||!enabled&&(dto.schemeId||memberReference))throw new BadRequestException('Positive election requires scheme and member reference; zero election requires neither');
  try{return await prisma.$transaction(async tx=>{
   const [staff,last]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.tier3Election.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}})]);
   if(!staff)throw new BadRequestException('Register employee first');if(last&&last.effectiveMonth>=dto.effectiveMonth)throw new BadRequestException('New election must be later than prior version');
   if(enabled){const scheme=await tx.tier3Scheme.findUnique({where:{id:dto.schemeId}});if(!scheme)throw new BadRequestException('Scheme not registered');const other=await tx.tier3Election.findFirst({where:{schemeId:scheme.id,memberReference,staffId:{not:staff.id}}});if(other)throw new ConflictException('Member reference belongs to another employee');}
   const row=await tx.tier3Election.create({data:{staffId:staff.id,schemeId:enabled?dto.schemeId:null,memberReference:enabled?memberReference:null,effectiveMonth:dto.effectiveMonth,employeeP:dto.employeeP,employerP:dto.employerP,reason,recordedBy:user.sub}});await audit(tx,user,'payroll.tier3.election.record',row.id);return {...row,authorization:'not_authorized'};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){conflict(e);}
 }
}
