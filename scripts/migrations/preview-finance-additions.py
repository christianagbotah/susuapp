"""Add only the reviewed finance schema changes to an isolated SQLite preview.
Never infer historical loan quotes, settlement receipts or membership from balances.
"""
import sqlite3, sys
from pathlib import Path
if len(sys.argv)!=3: raise SystemExit('usage: preview-finance-additions.py TARGET_DB VERIFIED_FIXTURE_DB')
target,fixture=map(lambda s:Path(s).resolve(),sys.argv[1:])
assert target.is_file() and fixture.is_file() and target!=fixture
with sqlite3.connect(str(target)) as db, sqlite3.connect(f'file:{fixture}?mode=ro',uri=True) as ref:
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('BEGIN IMMEDIATE')
    def columns(conn,table):return {r[1] for r in conn.execute(f'PRAGMA table_info("{table}")')}
    def names(conn):return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
    before=names(db)
    counts={t:db.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0] for t in before}
    additions={'Loan':['quoteJson'],'Contribution':['requestId','periodKey','transactionRef','journalEntryNo']}
    if 'AuthSession' in before and 'AuthSession' in names(ref):additions['AuthSession']=['mfaEnrollmentId','mfaMethod']
    if 'Tier3Scheme' in before and 'Tier3Scheme' in names(ref):additions['Tier3Scheme']=['recordedBy']
    for table,cols in additions.items():
        assert columns(ref,table)-columns(db,table)<=set(cols)
        for col in cols:
            if col not in columns(db,table):db.execute(f'ALTER TABLE "{table}" ADD COLUMN "{col}" TEXT')
    allowed={'MfaCredential','LoanExternalPayoutSettlement','LoanExternalPayoutObservation','LoanExternalPayoutClaim','PaymentRefundSettlement','PaystackCallbackEvidence','LoanRepaymentReversal','LoanRepaymentCorrectionReview','CashCorrection','TransferCorrection','SavingsCorrection','LoanResolutionReview','WalletWithdrawalReview','ManualJournalCorrection','AdminNotificationPreference','LoanExternalPayoutReview','PaymentIntent','PaymentProviderEvent','PaymentSettlement','PaymentRefundReview','LoginAttemptBucket','CashCustodyEvidence','OpeningBalanceReview','LoanRepayment','SusuMembership','AuthSession','PayrollStaff','Tier2Provider','Tier2Membership','PayrollSalaryVersion','PayrollDraftRun','PayrollEligibilityVersion','PayrollStatutoryIdentityVersion','PayrollDraftCorrection','PayrollSalaryAmendment','SusuCycleDraft','SusuCycleAuthorization','Tier3Scheme','Tier3Election','Tier3SchemeReview','Tier3ElectionReview','Tier3PeriodReview','AccountCatalogReview','SusuPayoutDraft','SusuPayoutReceipt','StatementComparisonReview','AccountingPeriodClose','IndividualSavingsReceipt','InternalTransferReceipt','CashCollection','CashIntakeReconciliation','PayrollAccrualPosting'}
    assert names(ref)-before<=allowed and before<=names(ref)
    for table in sorted((allowed & names(ref))-before):
        sql=ref.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone()[0]
        db.execute(sql)
    index_names={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
    for name,sql in ref.execute("SELECT name,sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL"):
        if name not in index_names:
            assert name.startswith(('MfaCredential_','LoanExternalPayoutSettlement_','LoanExternalPayoutObservation_','LoanExternalPayoutClaim_','PaymentRefundSettlement_','PaystackCallbackEvidence_','LoanRepaymentReversal_','LoanRepaymentCorrectionReview_','CashCorrection_','TransferCorrection_','SavingsCorrection_','LoanResolutionReview_','WalletWithdrawalReview_','ManualJournalCorrection_','AdminNotificationPreference_','LoanExternalPayoutReview_','PaymentIntent_','PaymentProviderEvent_','PaymentSettlement_','PaymentRefundReview_','LoginAttemptBucket_','CashCustodyEvidence_','OpeningBalanceReview_','LoanRepayment_','SusuMembership_','Contribution_','AuthSession_','PayrollStaff_','Tier2Provider_','Tier2Membership_','PayrollSalaryVersion_','PayrollDraftRun_','PayrollEligibilityVersion_','PayrollStatutoryIdentityVersion_','PayrollDraftCorrection_','PayrollSalaryAmendment_','SusuCycleDraft_','SusuCycleAuthorization_','Tier3Scheme_','Tier3Election_','Tier3SchemeReview_','Tier3ElectionReview_','Tier3PeriodReview_','AccountCatalogReview_','SusuPayoutDraft_','SusuPayoutReceipt_','StatementComparisonReview_','AccountingPeriodClose_','IndividualSavingsReceipt_','InternalTransferReceipt_','CashCollection_','CashIntakeReconciliation_','PayrollAccrualPosting_'))
            db.execute(sql)
    assert all(columns(db,t)==columns(ref,t) for t in names(ref))
    assert all(db.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0]==n for t,n in counts.items())
    assert db.execute('PRAGMA integrity_check').fetchone()==('ok',)
    assert not db.execute('PRAGMA foreign_key_check').fetchall()
    print('Additive migration verified; original table counts preserved:',len(counts))
