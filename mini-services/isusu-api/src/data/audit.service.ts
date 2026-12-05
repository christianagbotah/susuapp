import { Injectable, Logger } from '@nestjs/common';
import { prisma } from './persistence';
import { AuditEntryDto } from './types';

export interface AuditActor {
  id: string;
  name: string;
  role: string;
}

/** Server-recorded audit history. Legacy best-effort writers may not provide complete coverage. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  async log(
    actor: AuditActor,
    action: string,
    entityType: string,
    entityId: string,
    detail?: Record<string, unknown>,
  ): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          actorId: actor.id, actorName: actor.name, actorRole: actor.role,
          action, entityType, entityId,
          detail: detail ? JSON.stringify(detail) : null,
        },
      });
    } catch (e) {
      // Audit must never break the business action, but the failure is loud
      this.logger.error(`audit write failed for ${action} ${entityId}: ${e}`);
    }
  }

  async list(limit = 100,includeDetail=false): Promise<AuditEntryDto[]> {
    if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('Invalid audit limit');
    const rows = await prisma.auditLog.findMany({
      orderBy: [{createdAt:'desc'},{id:'desc'}], take:limit,
      select:{id:true,actorId:true,actorName:true,actorRole:true,action:true,entityType:true,entityId:true,createdAt:true,detail:includeDetail},
    });
    return rows.map((r) => {
      const raw=includeDetail&&'detail' in r?r.detail:null;
      let detail:Record<string,unknown>|undefined,detailStatus:'withheld'|'absent'|'available'|'invalid'=includeDetail?'absent':'withheld';
      if(raw!==null&&raw!==undefined){try{const parsed=JSON.parse(raw as string);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();detail=parsed;detailStatus='available';}catch{detailStatus='invalid';}}
      return {id:r.id,actorId:r.actorId,actorName:r.actorName,actorRole:r.actorRole,action:r.action,entityType:r.entityType,entityId:r.entityId,detail,detailStatus,createdAt:r.createdAt.toISOString()};
    });
  }
}
