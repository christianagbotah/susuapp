'use client';
import {ExternalPayoutReviewPanel} from '@/components/pages/shared/external-payout-review-panel';
import {CashCorrectionPanel} from '@/components/pages/shared/cash-correction-panel';
import {TransferCorrectionPanel} from '@/components/pages/shared/transfer-correction-panel';
import {SavingsCorrectionPanel} from '@/components/pages/shared/savings-correction-panel';
import {WithdrawalReviewPanel} from '@/components/pages/shared/withdrawal-review-panel';
import {RefundReviewPanel} from '@/components/pages/shared/refund-review-panel';
import {PaymentReconciliationPanel} from '@/components/pages/shared/payment-reconciliation-panel';
import {StatementReviewHistory} from '@/components/pages/shared/statement-review-history';
import {StatementComparison} from '@/components/pages/shared/statement-comparison';
import {JournalStatementComparison} from '@/components/pages/shared/journal-statement-comparison';
export function AccountantReconciliation(){return <div className="space-y-5"><div role="note" className="rounded-lg border bg-muted/40 p-3 text-sm">Recorded journal control accounts and independently supplied statement evidence only. Provider balances and external settlements are not authenticated by this screen.</div><PaymentReconciliationPanel/><RefundReviewPanel role="accountant"/><WithdrawalReviewPanel role="accountant"/><SavingsCorrectionPanel role="accountant"/><TransferCorrectionPanel role="accountant"/><CashCorrectionPanel role="accountant"/><ExternalPayoutReviewPanel role="accountant"/><JournalStatementComparison role="accountant"/><StatementReviewHistory role="accountant"/><details className="space-y-3"><summary className="cursor-pointer text-sm font-medium">Manual supplied-row comparison (not recorded book evidence)</summary><StatementComparison/></details></div>;}
