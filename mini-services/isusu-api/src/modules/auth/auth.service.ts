import {AdminPreferenceDto} from './dto/admin-preference.dto';
import { ForbiddenException, Injectable, UnauthorizedException, HttpException, HttpStatus, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {normalizeGhanaPhone} from './login-policy';
import {reserveLogin} from './durable-login-throttle';
import {prisma,type Tx} from '../../data/persistence';
import {Prisma} from '@prisma/client';
import {activeSessionEvidence,MAX_ACTIVE_SESSIONS,sessionAdmission} from './session-evidence';
import { DataStoreService } from '../../data/data-store.service';
import { LoginDto } from './dto/login.dto';
import {credentialKeyAvailable,mfaRuntime,sessionMfaAllowed,type MfaRuntime} from './mfa-runtime';
import {beginMfaEnrollment,confirmMfaEnrollment,consumeMfaProof} from './mfa-credential-store';
import {MfaBeginDto,MfaConfirmDto} from './dto/mfa.dto';
import { DurationString, JwtPayload, Role } from '../../data/types';

export interface AuthResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: Omit<import('../../data/types').ApiUser, 'passwordHash'>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly store: DataStoreService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  private readonly dummyHash=bcrypt.hashSync(randomBytes(32).toString('hex'),10);

  async login(dto: LoginDto): Promise<AuthResult> {
    const phone=normalizeGhanaPhone(dto.phone);
    if(!phone) throw new UnauthorizedException('Invalid phone number or PIN');
    let reservation:Awaited<ReturnType<typeof reserveLogin>>;
    try{reservation=await reserveLogin(phone,this.config.get<string>('jwtSecret')??'');}catch{throw new HttpException('Login temporarily unavailable',HttpStatus.SERVICE_UNAVAILABLE);}
    if(!reservation)throw new HttpException('Too many login attempts. Try again later.',HttpStatus.TOO_MANY_REQUESTS);
    const user=await this.store.findUserByPhone(phone);
    const valid=await bcrypt.compare(dto.pin,user?.passwordHash||this.dummyHash);
    if(!user||!user.passwordHash||!valid) throw new UnauthorizedException('Invalid phone number or PIN');

    const payload: JwtPayload = { sub: user.id, phone: user.phone, role: user.role, name: user.name, jti:randomUUID() };
    const expiresIn = (this.config.get<string>('jwtExpiresIn') || '12h') as DurationString;
    const accessToken = await this.jwtService.signAsync(payload, { expiresIn });

    const claims=await this.jwtService.verifyAsync<JwtPayload & {exp:number}>(accessToken);
    if(!claims.jti||!Number.isSafeInteger(claims.exp))throw new UnauthorizedException('Session creation failed');
    // Only return a signed token after durable admission. Recheck the exact
    // verified credential and identity under the same serializable transaction.
    try{
      await prisma.$transaction(async tx=>{
        const now=new Date(),expiresAt=new Date(claims.exp*1000);
        const current=await tx.user.findUnique({where:{id:user.id},select:{id:true,phone:true,role:true,passwordHash:true}});
        const activeCount=await tx.authSession.count({where:{userId:user.id,revokedAt:null,expiresAt:{gt:now}}});
        const admission=sessionAdmission({id:user.id,phone:user.phone,role:user.role,passwordHash:user.passwordHash??null},current,activeCount,expiresAt,now);
        if(admission==='identity_changed')throw new UnauthorizedException('Invalid phone number or PIN');
        if(admission==='capacity')throw new HttpException('Active session limit reached. Sign out another session first.',HttpStatus.TOO_MANY_REQUESTS);
        if(admission!=='allowed')throw new HttpException('Login temporarily unavailable',HttpStatus.SERVICE_UNAVAILABLE);
        const credential=await tx.mfaCredential.findUnique({where:{userId:user.id},select:{state:true,enrollmentId:true,seedEnvelope:true}});
        let factor:{mfaEnrollmentId:string|null;mfaMethod:string|null}={mfaEnrollmentId:null,mfaMethod:null};
        if(credential?.state==='active'){
          const cfg=mfaRuntime();
          if(!cfg)throw new HttpException('Authenticator verification unavailable',HttpStatus.SERVICE_UNAVAILABLE);
          if(!dto.factorKind||!dto.factorCode)throw new UnauthorizedException('Authenticator or recovery code required');
          try{
            const proof=await consumeMfaProof(tx,cfg.instance,user.id,{kind:dto.factorKind,code:dto.factorCode},cfg.keys,now);
            factor={mfaEnrollmentId:proof.enrollmentId,mfaMethod:proof.method};
          }catch{throw new UnauthorizedException('Invalid authenticator or recovery code');}
        }else if(dto.factorKind!==undefined||dto.factorCode!==undefined){
          throw new UnauthorizedException('Invalid authenticator or recovery code');
        }
        if(!sessionMfaAllowed(credential,factor,credentialKeyAvailable(credential,user.id,mfaRuntime())))throw new UnauthorizedException('Session factor not verified');
        await tx.authSession.create({data:{id:claims.jti!,userId:user.id,expiresAt,...factor}});
        // Clear only this successful reservation; concurrent later attempts survive.
        await tx.loginAttemptBucket.deleteMany({where:reservation});
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:5000});
    }catch(e){
      if(e instanceof HttpException)throw e;
      throw new HttpException('Login temporarily unavailable',HttpStatus.SERVICE_UNAVAILABLE);
    }
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: this.store.sanitizeUser(user),
    };
  }

  private async sessionActor(tx:Tx,user:JwtPayload,now:Date){
    if(!user.jti)throw new UnauthorizedException('Invalid session');
    const current=await tx.authSession.findFirst({where:{id:user.jti,userId:user.sub,revokedAt:null,expiresAt:{gt:now}}});
    const actor=await tx.user.findUnique({where:{id:user.sub},select:{id:true,name:true,phone:true,role:true}});
    if(!current||!actor||actor.role!==user.role||actor.phone!==user.phone)throw new UnauthorizedException('Inactive session');
    const credential=await tx.mfaCredential.findUnique({where:{userId:actor.id},select:{state:true,enrollmentId:true,seedEnvelope:true}});
    if(!sessionMfaAllowed(credential,current,credentialKeyAvailable(credential,actor.id,mfaRuntime())))throw new UnauthorizedException('Session factor not verified');
    return actor;
  }
  async mfaStatus(user:JwtPayload){
    return prisma.$transaction(async tx=>{
      const now=new Date(),actor=await this.sessionActor(tx,user,now);
      const row=await tx.mfaCredential.findUnique({where:{userId:actor.id},select:{state:true,pendingExpiresAt:true}});
      if(!mfaRuntime())return {enabled:false,state:'not_configured'};
      if(!row||row.state==='pending'&&row.pendingExpiresAt&&row.pendingExpiresAt<=now)return {enabled:true,state:'not_enrolled'};
      if(row.state==='active')return {enabled:true,state:'active'};
      if(row.state==='pending'&&row.pendingExpiresAt&&row.pendingExpiresAt>now)return {enabled:true,state:'pending',expiresAt:row.pendingExpiresAt.toISOString()};
      throw new HttpException('Authenticator status unavailable',HttpStatus.SERVICE_UNAVAILABLE);
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }
  private async mfaAction<T>(user:JwtPayload,pin:string,operation:(tx:Tx,cfg:MfaRuntime,actor:{id:string;name:string;role:string},now:Date)=>Promise<T>){
    const cfg=mfaRuntime();
    if(!cfg)throw new ForbiddenException('Authenticator enrollment not commissioned');
    let reservation:Awaited<ReturnType<typeof reserveLogin>>;
    try{reservation=await reserveLogin(user.phone,this.config.get<string>('jwtSecret')??'');}
    catch{throw new HttpException('Authenticator verification unavailable',HttpStatus.SERVICE_UNAVAILABLE);}
    if(!reservation)throw new HttpException('Too many attempts. Try again later.',HttpStatus.TOO_MANY_REQUESTS);
    const verified=await prisma.user.findUnique({where:{id:user.sub},select:{id:true,phone:true,role:true,passwordHash:true}});
    if(!verified||verified.phone!==user.phone||verified.role!==user.role||!await bcrypt.compare(pin,verified.passwordHash))
      throw new UnauthorizedException('Invalid current credential');
    try{
      return await prisma.$transaction(async tx=>{
        const now=new Date(),actor=await this.sessionActor(tx,user,now);
        const current=await tx.user.findUnique({where:{id:actor.id},select:{phone:true,role:true,passwordHash:true}});
        if(!current||current.passwordHash!==verified.passwordHash||current.phone!==verified.phone||current.role!==verified.role)
          throw new UnauthorizedException('Invalid current credential');
        const result=await operation(tx,cfg,actor,now);
        await tx.loginAttemptBucket.deleteMany({where:reservation!});
        return result;
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:5000});
    }catch(e){
      if(e instanceof HttpException)throw e;
      throw new ConflictException('Authenticator operation not verified. Check your account status before retrying.');
    }
  }
  async mfaBegin(user:JwtPayload,dto:MfaBeginDto){
    return this.mfaAction(user,dto.pin,async(tx,cfg,actor,now)=>{
      const result=await beginMfaEnrollment(tx,cfg.instance,actor.id,cfg.active,now);
      await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'auth.mfa.begin',entityType:'mfa_credential',entityId:result.enrollmentId,detail:'Owner initiated authenticator enrollment'}});
      return result;
    });
  }
  async mfaConfirm(user:JwtPayload,dto:MfaConfirmDto){
    return this.mfaAction(user,dto.pin,async(tx,cfg,actor,now)=>{
      const result=await confirmMfaEnrollment(tx,cfg.instance,actor.id,dto.enrollmentId,dto.code,cfg.keys,now);
      await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'auth.mfa.confirm',entityType:'mfa_credential',entityId:result.enrollmentId,detail:'Owner confirmed authenticator; earlier sessions revoked'}});
      return {...result,requiresSignIn:true};
    });
  }
  async sessions(user:JwtPayload){
    return prisma.$transaction(async tx=>{
      const now=new Date();await this.sessionActor(tx,user,now);
      const rows=await tx.authSession.findMany({where:{userId:user.sub,revokedAt:null,expiresAt:{gt:now}},orderBy:[{createdAt:'desc'},{id:'asc'}],take:MAX_ACTIVE_SESSIONS+1});
      try{return {sessions:activeSessionEvidence(rows,user.sub,user.jti!,now),asOf:now.toISOString()};}catch{throw new BadRequestException('Complete active session evidence unavailable');}
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }
  async revokeOtherSession(user:JwtPayload,id:string){
    if(id===user.jti)throw new BadRequestException('Use sign out for the current session');
    try{return await prisma.$transaction(async tx=>{
      const now=new Date(),actor=await this.sessionActor(tx,user,now);
      const target=await tx.authSession.findFirst({where:{id,userId:actor.id}});
      if(!target)throw new NotFoundException('Session not found');
      if(target.revokedAt)return {id,revoked:true,replayed:true};
      if(target.expiresAt<=now)throw new ConflictException('Session already expired; reload active sessions');
      const changed=await tx.authSession.updateMany({where:{id,userId:actor.id,revokedAt:null,expiresAt:{gt:now}},data:{revokedAt:now}});
      if(changed.count!==1)throw new ConflictException('Session changed; reload active sessions');
      await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'auth.session.revoke',entityType:'auth_session',entityId:id,detail:'Owner revoked another authenticated session'}});
      return {id,revoked:true,replayed:false};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2034','P2028'].includes(e.code))throw new ConflictException('Session changed; reload active sessions');throw e;}
  }


  async revokeOtherSessions(user:JwtPayload){
    try{return await prisma.$transaction(async tx=>{
      const now=new Date(),actor=await this.sessionActor(tx,user,now);
      const rows=await tx.authSession.findMany({where:{userId:actor.id,revokedAt:null,expiresAt:{gt:now}},orderBy:{id:'asc'},take:MAX_ACTIVE_SESSIONS+1});
      let active:ReturnType<typeof activeSessionEvidence>;
      try{active=activeSessionEvidence(rows,actor.id,user.jti!,now);}catch{throw new ConflictException('Complete active session evidence unavailable');}
      const ids=active.filter(s=>!s.current).map(s=>s.id);
      if(!ids.length)return {revoked:true,revokedCount:0,currentPreserved:true};
      const changed=await tx.authSession.updateMany({where:{id:{in:ids},userId:actor.id,revokedAt:null,expiresAt:{gt:now}},data:{revokedAt:now}});
      if(changed.count!==ids.length)throw new ConflictException('Sessions changed; reload before retrying');
      await tx.auditLog.createMany({data:ids.map(id=>({actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'auth.session.revoke',entityType:'auth_session',entityId:id,detail:'Owner revoked other active sessions in one operation'}))});
      return {revoked:true,revokedCount:changed.count,currentPreserved:true};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2034','P2028'].includes(e.code))throw new ConflictException('Sessions changed; reload before retrying');throw e;}
  }


  async adminPreferences(user:JwtPayload){
    return prisma.$transaction(async tx=>{
      const actor=await this.sessionActor(tx,user,new Date());
      if(actor.role!=='admin')throw new ForbiddenException('Administrator required');
      const row=await tx.adminNotificationPreference.findUnique({where:{userId:actor.id}});
      return {scope:'personal_informational_preferences',delivery:'not_verified',securityAlerts:'not_configurable',owner:actor.id,record:row?{revision:row.revision,loanAlerts:row.loanAlerts,agentAlerts:row.agentAlerts,systemUpdates:row.systemUpdates,updatedAt:row.updatedAt}:null};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }
  async saveAdminPreferences(user:JwtPayload,dto:AdminPreferenceDto){
    try{return await prisma.$transaction(async tx=>{
      const actor=await this.sessionActor(tx,user,new Date());
      if(actor.role!=='admin')throw new ForbiddenException('Administrator required');
      const current=await tx.adminNotificationPreference.findUnique({where:{userId:actor.id}});
      if((current?.revision??0)!==dto.revision)throw new ConflictException('Preferences changed; reload before saving');
      const terms={loanAlerts:dto.loanAlerts,agentAlerts:dto.agentAlerts,systemUpdates:dto.systemUpdates};
      if(current&&Object.entries(terms).every(([k,v])=>current[k as keyof typeof terms]===v))return {revision:current.revision,recorded:true,changed:false};
      if(current){
        const r=await tx.adminNotificationPreference.updateMany({where:{userId:actor.id,revision:dto.revision},data:{...terms,revision:{increment:1}}});
        if(r.count!==1)throw new ConflictException('Preferences changed; reload before saving');
      }else await tx.adminNotificationPreference.create({data:{userId:actor.id,revision:1,...terms}});
      await tx.auditLog.create({data:{actorId:actor.id,actorName:actor.name,actorRole:actor.role,action:'auth.preferences.record',entityType:'admin_notification_preference',entityId:actor.id,detail:JSON.stringify({revision:dto.revision+1,...terms,delivery:'not_verified'})}});
      return {revision:dto.revision+1,recorded:true,changed:true};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2028'].includes(e.code))throw new ConflictException('Preferences changed; reload before saving');throw e;}
  }

  async profile(userId:string) {
    const user=await this.store.findUserById(userId);
    if(!user) throw new UnauthorizedException('Invalid or expired session');
    return this.store.sanitizeUser(user);
  }

  async logout(user:JwtPayload) {
    if(!user.jti)throw new UnauthorizedException('Invalid session');
    await prisma.authSession.updateMany({where:{id:user.jti,userId:user.sub,revokedAt:null},data:{revokedAt:new Date()}});
    return {revoked:true};
  }

  async verifyToken(token: string): Promise<JwtPayload> {
    return this.jwtService.verifyAsync<JwtPayload>(token);
  }

  hasRole(payload: JwtPayload, role: Role): boolean {
    return payload.role === role;
  }
}
