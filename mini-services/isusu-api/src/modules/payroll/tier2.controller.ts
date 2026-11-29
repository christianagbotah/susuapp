import {BadRequestException, Body, ConflictException, Controller, Get, Post, UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiTags} from '@nestjs/swagger';
import {IsString,MaxLength,MinLength,Matches} from 'class-validator';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {CurrentUser} from '../../common/decorators/current-user.decorator';
import {JwtPayload} from '../../data/types';
class ProviderDto {
 @IsString() @MinLength(2) @MaxLength(150) name:string;
 @IsString() @MinLength(2) @MaxLength(150) schemeName:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,79}$/) schemeReference:string;
}
class StaffDto {
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/) staffCode:string;
 @IsString() @MinLength(2) @MaxLength(150) name:string;
}
class MembershipDto {
 @IsString() @MaxLength(100) staffId:string;
 @IsString() @MaxLength(100) providerId:string;
 @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,99}$/) memberId:string;
 @IsString() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) effectiveMonth:string;
}
const clean=(s:string)=>{const v=s.trim();if(v.length<2)throw new BadRequestException('Enter a valid name');return v;};
const key=(s:string)=>s.trim().toUpperCase();
function duplicate(error:unknown):never {if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw new ConflictException('This reference or assignment already exists');throw error;}
async function audit(tx:Prisma.TransactionClient,user:JwtPayload,action:string,entityId:string){await tx.auditLog.create({data:{actorId:user.sub,actorName:user.name,actorRole:user.role,action,entityType:'payroll_pension',entityId,detail:'Administrative record change; personal identifiers excluded'}});}
@ApiTags('Payroll pension') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard)
@Controller('payroll/tier2')
export class Tier2Controller {
 @Get() @Roles('admin','accountant')
 async list(){const [providers,staff]=await Promise.all([prisma.tier2Provider.findMany({orderBy:{name:'asc'}}),prisma.payrollStaff.findMany({orderBy:{staffCode:'asc'},include:{memberships:{orderBy:{effectiveMonth:'desc'},include:{provider:true}}}})]);return {providers,staff};}
 @Post('providers') @Roles('admin')
 async provider(@CurrentUser() user:JwtPayload,@Body() dto:ProviderDto){try{return await prisma.$transaction(async tx=>{const row=await tx.tier2Provider.create({data:{name:clean(dto.name),schemeName:clean(dto.schemeName),schemeReference:key(dto.schemeReference)}});await audit(tx,user,'payroll.tier2.provider.create',row.id);return row;});}catch(e){duplicate(e);}}
 @Post('staff') @Roles('admin')
 async staff(@CurrentUser() user:JwtPayload,@Body() dto:StaffDto){try{return await prisma.$transaction(async tx=>{const row=await tx.payrollStaff.create({data:{staffCode:key(dto.staffCode),name:clean(dto.name)}});await audit(tx,user,'payroll.staff.create',row.id);return row;});}catch(e){duplicate(e);}}
 @Post('memberships') @Roles('admin')
 async membership(@CurrentUser() user:JwtPayload,@Body() dto:MembershipDto){try{return await prisma.$transaction(async tx=>{const [staff,provider,last]=await Promise.all([tx.payrollStaff.findUnique({where:{id:dto.staffId}}),tx.tier2Provider.findUnique({where:{id:dto.providerId}}),tx.tier2Membership.findFirst({where:{staffId:dto.staffId},orderBy:{effectiveMonth:'desc'}})]);if(!staff||!provider)throw new BadRequestException('Select a registered employee and scheme');if(last&&dto.effectiveMonth<=last.effectiveMonth)throw new BadRequestException('New assignment must be later than the previous assignment');const row=await tx.tier2Membership.create({data:{staffId:staff.id,providerId:provider.id,memberId:key(dto.memberId),effectiveMonth:dto.effectiveMonth}});await audit(tx,user,'payroll.tier2.membership.assign',row.id);return row;});}catch(e){duplicate(e);}}
}
