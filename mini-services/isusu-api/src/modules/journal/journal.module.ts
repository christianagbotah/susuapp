import { Module } from '@nestjs/common';
import {AccountCatalogController} from './account-catalog.controller';
import {PeriodCloseController} from './period-close.controller';
import {YearEndEvidenceController} from './year-end-evidence.controller';
import {CashFlowEvidenceController} from './cash-flow-evidence.controller';
import {OpeningBalanceController} from './opening-balance.controller';
import {StatementEvidenceController} from './statement-evidence.controller';
import {PortfolioReconciliationController} from './portfolio-reconciliation.controller';
import {SourceReconciliationController} from './source-reconciliation.controller';
import {ManualCorrectionController} from './manual-correction.controller';
import { JournalController } from './journal.controller';

@Module({
  controllers: [ManualCorrectionController,JournalController,AccountCatalogController,PeriodCloseController,SourceReconciliationController,PortfolioReconciliationController,StatementEvidenceController,OpeningBalanceController,CashFlowEvidenceController,YearEndEvidenceController],
})
export class JournalModule {}
