import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { prisma } from '../../data/persistence';
import { JwtPayload } from '../../data/types';
import {credentialKeyAvailable,mfaRuntime,sessionMfaAllowed} from '../../modules/auth/mfa-runtime';
import {assertBoundSubscription} from './subscription-rehearsal-reader';

/**
 * Custom JWT guard (no passport dependency).
 * Verifies the Bearer token and attaches the payload to request.user.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const auth: string | undefined = request.headers?.authorization;
    if (!auth?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(auth.slice(7));
      if(typeof payload.sub!=='string'||!payload.sub||typeof payload.jti!=='string'||!payload.jti) throw new Error('Invalid subject or session');
      const session=await prisma.authSession.findUnique({where:{id:payload.jti},select:{userId:true,expiresAt:true,revokedAt:true,mfaEnrollmentId:true,mfaMethod:true}});
      if(!session||session.userId!==payload.sub||session.revokedAt||session.expiresAt<=new Date())throw new Error('Inactive session');
      const current=await prisma.user.findUnique({where:{id:payload.sub},select:{id:true,name:true,phone:true,role:true}});
      if(!current||current.role!==payload.role||current.phone!==payload.phone) throw new Error('Session identity changed');
      const credential=await prisma.mfaCredential.findUnique({where:{userId:payload.sub},select:{state:true,enrollmentId:true,seedEnvelope:true}});
      if(!sessionMfaAllowed(credential,session,credentialKeyAvailable(credential,payload.sub,mfaRuntime())))throw new Error('Session factor not verified');
      request.user={...payload,sub:current.id,name:current.name,phone:current.phone,role:current.role};
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    await assertBoundSubscription(context);
    return true;
  }
}
