import { Module } from '@nestjs/common';
import {AccountCatalogController} from './account-catalog.controller';
import {PeriodCloseController} from './period-close.controller';
import {PortfolioReconciliationController} from './portfolio-reconciliation.controller';
import {SourceReconciliationController} from './source-reconciliation.controller';
import { JournalController } from './journal.controller';

@Module({
  controllers: [JournalController,AccountCatalogController,PeriodCloseController,SourceReconciliationController,PortfolioReconciliationController],
})
export class JournalModule {}
