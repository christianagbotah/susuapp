import {BadRequestException,ConflictException,ForbiddenException,HttpException,ServiceUnavailableException,UnauthorizedException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import {prisma} from '../../data/persistence';
import type {JwtPayload} from '../../data/types';
import {reserveLogin,clearSuccessfulLogin} from '../auth/durable-login-throttle';
import {deploymentBoundary} from '../../config/institution-boundary';

const roles=new Set(['customer','agent','treasurer','loan_officer','branch_manager','accountant','teller','field_supervisor','compliance_officer']);
const fixtures=new Set(['file:/tmp/isusu-ci.db','postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public','postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci_transfer?schema=public']);
const fields=['name','email','phone','role','pin','adminPin'];
export function pilotEnrollmentMode(env:NodeJS.ProcessEnv):'internal_pilot'|'disposable_fixture'|null{
 if(env.ISUSU_SUBSCRIPTION_MODE!==undefined||Object.keys(env).some(k=>k.startsWith('ISUSU_SAAS_')))return null;
 if(env.NODE_ENV!=='production'&&env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'&&fixtures.has(env.DATABASE_URL??''))return 'disposable_fixture';
 if(env.NODE_ENV!=='production'||env.ISUSU_PILOT_ENROLLMENT!=='1'||env.ISUSU_INSTANCE_CODE!=='lightworld_pilot')return null;
 try{const b=deploymentBoundary(env);return b.kind==='postgres_preview'&&b.database==='isusupro_lightworld_pilot'?'internal_pilot':null;}catch{return null;}
}
export function parsePilotEnrollment(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==fields.length||!fields.every(k=>Object.hasOwn(raw,k)))throw new BadRequestException('Invalid enrollment input');
 const v=raw as Record<string,unknown>;
 if(!fields.every(k=>typeof v[k]==='string'))throw new BadRequestException('Invalid enrollment input');
 const {name,email,phone,role,pin,adminPin}=v as Record<string,string>;
 if(name.trim()!==name||name.length<2||name.length>100||/[\x00-\x1f\x7f]/.test(name)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^0[2-5]\d{8}$/.test(phone)||!roles.has(role)||!/^\d{6}$/.test(pin)||/^(\d)\1{5}$/.test(pin)||['123456','654321','012345','543210','112233','121212','123123'].includes(pin)||!/^\d{6}$/.test(adminPin)||pin===adminPin)throw new BadRequestException('Invalid enrollment input');
 return {name,email:email.toLowerCase(),phone,role,pin,adminPin};
}
const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:3000,timeout:10000} as const;
export async function enrollPilotMember(actor:JwtPayload,raw:unknown,secret:string){
 const mode=pilotEnrollmentMode(process.env);
 if(!mode||actor.role!=='admin'||!actor.jti)throw new ForbiddenException('Pilot enrollment is not authorized');
 const input=parsePilotEnrollment(raw);
 try{
  const admin=await prisma.user.findUnique({where:{id:actor.sub},select:{id:true,phone:true,role:true,passwordHash:true}});
  if(!admin||admin.role!=='admin'||admin.phone!==actor.phone||!admin.passwordHash)throw new UnauthorizedException('Administrator authorization required');
  const reservation=await reserveLogin(admin.phone,secret);
  if(!reservation)throw new HttpException('Too many authorization attempts',429);
  if(!await bcrypt.compare(input.adminPin,admin.passwordHash))throw new UnauthorizedException('Administrator authorization required');
  await clearSuccessfulLogin(reservation);
  const hash=await bcrypt.hash(input.pin,12);
  return await prisma.$transaction(async tx=>{
   const session=await tx.authSession.findFirst({where:{id:actor.jti,userId:actor.sub,revokedAt:null,expiresAt:{gt:new Date()}}});
   const current=await tx.user.findUnique({where:{id:actor.sub},select:{id:true,name:true,phone:true,role:true,branch:true,passwordHash:true}});
   if(!session||!current||current.role!=='admin'||current.phone!==actor.phone||current.passwordHash!==admin.passwordHash||!current.branch)throw new UnauthorizedException('Administrator authorization required');
   if(mode==='internal_pilot'){
    const proof=await tx.$queryRaw`SELECT current_database()::text AS db, current_user::text AS role, NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS restricted FROM pg_roles WHERE rolname=current_user` as {db:string;role:string;restricted:boolean}[];
    if(proof.length!==1||proof[0].db!=='isusupro_lightworld_pilot'||proof[0].role!=='isusupro_lightworld_pilot_app'||proof[0].restricted!==true||await tx.auditLog.count({where:{actorId:current.id,entityId:current.id,action:'institution.admin.bootstrap'}})!==1)throw new ForbiddenException('Pilot bootstrap evidence unavailable');
   }
   const accounts=await tx.user.findMany({take:21,select:{phone:true,email:true}});
   if(accounts.length>=20)throw new ConflictException('Internal pilot account cap reached');
   if(accounts.some(u=>u.phone===input.phone||u.email.toLowerCase()===input.email))throw new ConflictException('Account already exists');
   const user=await tx.user.create({data:{name:input.name,email:input.email,phone:input.phone,role:input.role,branch:current.branch,memberSince:new Date().toISOString().slice(0,10),kycLevel:'none',passwordHash:hash},select:{id:true,name:true,role:true,branch:true,memberSince:true,kycLevel:true}});
   await tx.auditLog.create({data:{actorId:current.id,actorName:current.name,actorRole:'admin',action:'institution.member.enroll',entityType:'user',entityId:user.id,detail:JSON.stringify({method:'authenticated_in_person_pilot',role:input.role,commercialActivation:false})}});
   return {state:'enrolled',account:user,financialActivation:'disabled'};
  },options);
 }catch(e){
  if(e instanceof HttpException)throw e;
  if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Enrollment not confirmed; refresh the account directory before retrying');
  throw new ServiceUnavailableException('Enrollment not confirmed; refresh the account directory before retrying');
 }
}
