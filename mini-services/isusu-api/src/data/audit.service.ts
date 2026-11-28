import { Injectable, Logger } from '@nestjs/common';
import { prisma } from './persistence';
import { AuditEntryDto } from './types';

export interface AuditActor {
  id: string;
  name: string;
  role: string;
}

/**
 * Append-only audit trail. Every state-changing or money-moving
 * action is recorded server-side with the actor resolved from the
 * verified JWT — the client can never claim someone else's identity.
 */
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

  async list(limit = 100): Promise<AuditEntryDto[]> {
    const rows = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' }, take: Math.min(limit, 500),
    });
    return rows.map((r) => ({
      id: r.id, actorId: r.actorId, actorName: r.actorName, actorRole: r.actorRole,
      action: r.action, entityType: r.entityType, entityId: r.entityId,
      detail: r.detail ? (JSON.parse(r.detail) as Record<string, unknown>) : undefined,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
