import { Global, Module } from '@nestjs/common';
import { DataStoreService } from './data-store.service';
import { JournalService } from './journal.service';
import { AuditService } from './audit.service';

/**
 * Global data module — Prisma-backed store, journal and audit
 * services available to every feature module without re-importing.
 */
@Global()
@Module({
  providers: [DataStoreService, JournalService, AuditService],
  exports: [DataStoreService, JournalService, AuditService],
})
export class DataModule {}
