import { Injectable, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import {randomBytes} from 'node:crypto';
import {normalizeGhanaPhone,LoginThrottle} from './login-policy';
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

  private readonly throttle=new LoginThrottle();
  private readonly dummyHash=bcrypt.hashSync(randomBytes(32).toString('hex'),10);

  async login(dto: LoginDto): Promise<AuthResult> {
    const phone=normalizeGhanaPhone(dto.phone);
    if(!phone) throw new UnauthorizedException('Invalid phone number or PIN');
    if(!this.throttle.reserve(phone)) throw new HttpException('Too many login attempts. Try again later.',HttpStatus.TOO_MANY_REQUESTS);
    const user=await this.store.findUserByPhone(phone);
    const valid=await bcrypt.compare(dto.pin,user?.passwordHash||this.dummyHash);
    if(!user||!user.passwordHash||!valid) throw new UnauthorizedException('Invalid phone number or PIN');
    this.throttle.clear(phone);

    const payload: JwtPayload = { sub: user.id, phone: user.phone, role: user.role, name: user.name };
    const expiresIn = (this.config.get<string>('jwtExpiresIn') || '12h') as DurationString;
    const accessToken = await this.jwtService.signAsync(payload, { expiresIn });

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

  async verifyToken(token: string): Promise<JwtPayload> {
    return this.jwtService.verifyAsync<JwtPayload>(token);
  }

  hasRole(payload: JwtPayload, role: Role): boolean {
    return payload.role === role;
  }
}
