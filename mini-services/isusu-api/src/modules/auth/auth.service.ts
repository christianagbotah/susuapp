import { Injectable, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {normalizeGhanaPhone} from './login-policy';
import {reserveLogin,clearSuccessfulLogin} from './durable-login-throttle';
import {prisma} from '../../data/persistence';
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
