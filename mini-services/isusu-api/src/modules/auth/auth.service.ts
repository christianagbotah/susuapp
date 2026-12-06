import { Injectable, UnauthorizedException, HttpException, HttpStatus, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {normalizeGhanaPhone} from './login-policy';
import {reserveLogin,clearSuccessfulLogin} from './durable-login-throttle';
import {prisma,type Tx} from '../../data/persistence';
import {Prisma} from '@prisma/client';
import {activeSessionEvidence} from './session-evidence';
import { DataStoreService } from '../../data/data-store.service';
import { LoginDto } from './dto/login.dto';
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
    try{await clearSuccessfulLogin(reservation);}catch{throw new HttpException('Login temporarily unavailable',HttpStatus.SERVICE_UNAVAILABLE);}

    const payload: JwtPayload = { sub: user.id, phone: user.phone, role: user.role, name: user.name, jti:randomUUID() };
    const expiresIn = (this.config.get<string>('jwtExpiresIn') || '12h') as DurationString;
    const accessToken = await this.jwtService.signAsync(payload, { expiresIn });

    const claims=await this.jwtService.verifyAsync<JwtPayload & {exp:number}>(accessToken);
    if(!claims.jti||!Number.isSafeInteger(claims.exp))throw new UnauthorizedException('Session creation failed');
    await prisma.authSession.create({data:{id:claims.jti,userId:user.id,expiresAt:new Date(claims.exp*1000)}});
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
    return actor;
  }
  async sessions(user:JwtPayload){
    return prisma.$transaction(async tx=>{
      const now=new Date();await this.sessionActor(tx,user,now);
      const rows=await tx.authSession.findMany({where:{userId:user.sub,revokedAt:null,expiresAt:{gt:now}},orderBy:[{createdAt:'desc'},{id:'asc'}],take:201});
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
      const rows=await tx.authSession.findMany({where:{userId:actor.id,revokedAt:null,expiresAt:{gt:now}},orderBy:{id:'asc'},take:201});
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
