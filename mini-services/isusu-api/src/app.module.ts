import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { DataModule } from './data/data.module';
import { GlobalJwtModule } from './common/global-jwt.module';
import { HealthController } from './modules/health/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { WalletsModule } from './modules/wallets/wallets.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { SusuModule } from './modules/susu/susu.module';
import { LoansModule } from './modules/loans/loans.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { JournalModule } from './modules/journal/journal.module';
import {RefundReviewController} from './modules/integrations/refund-review.controller';
import {PaymentReconciliationController} from './modules/integrations/payment-reconciliation.controller';
import {HubtelReadinessController} from './modules/integrations/hubtel-readiness.controller';
import {StatementMatchController} from './modules/reconciliation/statement-match.controller';
import {Tier3Controller} from './modules/payroll/tier3.controller';
import { Tier2Controller } from './modules/payroll/tier2.controller';
import {AccrualPostingController} from './modules/payroll/accrual-posting.controller';
import { PayrollRunController } from './modules/payroll/payroll-run.controller';
import { PayrollController } from './modules/payroll/payroll.controller';
import {CustodyEvidenceController} from './modules/cash-collection/custody-evidence.controller';
import {IntakeReconciliationController} from './modules/cash-collection/intake-reconciliation.controller';
import {CashCorrectionController} from './modules/cash-collection/cash-correction.controller';
import {CashCollectionController} from './modules/cash-collection/cash-collection.controller';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    DataModule,
    GlobalJwtModule,
    AuthModule,
    UsersModule,
    WalletsModule,
    TransactionsModule,
    SusuModule,
    LoansModule,
    NotificationsModule,
  JournalModule,
  AuditModule,
  ],
  controllers: [HealthController,PayrollController,Tier2Controller,Tier3Controller,PayrollRunController,AccrualPostingController,StatementMatchController,HubtelReadinessController,PaymentReconciliationController,RefundReviewController,CashCorrectionController,CashCollectionController,IntakeReconciliationController,CustodyEvidenceController],
})
export class AppModule {}
