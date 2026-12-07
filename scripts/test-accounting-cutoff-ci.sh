#!/usr/bin/env bash
# Disposable GitHub service only; no live database or customer data.
set -euo pipefail
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${ISUSU_POSTGRES_CI_CONTAINER:-} =~ ^[a-f0-9]{12,64}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
psql_ci(){ docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusu_ci "$@"; }
case "${1:-}" in
prepare)
 psql_ci <<'SQL'
BEGIN;
INSERT INTO "JournalEntry"(id,"entryNo",date,memo,"postedBy",source) VALUES('qa-cutoff-historical','JV-CUTOFF-QA',date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC')-interval '1 day','Synthetic historical cutoff evidence','QA','manual');
INSERT INTO "JournalLine"(id,"entryId",account,"debitP","creditP") VALUES('qa-cutoff-line-a','qa-cutoff-historical','Synthetic cutoff debit',100,0),('qa-cutoff-line-b','qa-cutoff-historical','Synthetic cutoff credit',0,100);
COMMIT;
SQL
 ;;
verify)
 psql_ci <<'SQL'
DO $$ DECLARE closed_before timestamp; n integer; BEGIN
SELECT max(c."cutoff") INTO closed_before FROM "AccountingPeriodClose" c WHERE c.status='closed';
IF closed_before IS NULL OR NOT EXISTS(SELECT 1 FROM "JournalEntry" WHERE id='qa-cutoff-historical' AND date<closed_before) THEN RAISE EXCEPTION 'Expected historical closure fixture absent'; END IF;
BEGIN UPDATE "JournalEntry" SET memo='Invalid rewrite' WHERE id='qa-cutoff-historical'; RAISE EXCEPTION 'Closed entry rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE "JournalLine" SET "debitP"=101 WHERE id='qa-cutoff-line-a'; RAISE EXCEPTION 'Closed line rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "JournalLine" WHERE id='qa-cutoff-line-a'; RAISE EXCEPTION 'Closed line deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN INSERT INTO "JournalLine"(id,"entryId",account,"debitP","creditP") VALUES('qa-cutoff-extra','qa-cutoff-historical','Invalid extra line',1,0); RAISE EXCEPTION 'Closed line insertion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN INSERT INTO "JournalEntry"(id,"entryNo",date,memo,"postedBy") VALUES('qa-cutoff-backdate','JV-CUTOFF-BACKDATE',closed_before-interval '1 second','Invalid backdate','QA'); RAISE EXCEPTION 'Backdating permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE "AccountingPeriodClose" SET status='draft' WHERE status='closed'; RAISE EXCEPTION 'Closed cutoff reopened'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "AccountingPeriodClose" WHERE status='closed'; RAISE EXCEPTION 'Closed cutoff deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
-- All three review families have independently reviewed fixtures from the domain suite.
IF NOT EXISTS(SELECT 1 FROM "OpeningBalanceReview" WHERE status='reviewed') OR NOT EXISTS(SELECT 1 FROM "AccountCatalogReview" WHERE status='reviewed') OR NOT EXISTS(SELECT 1 FROM "StatementComparisonReview" WHERE status='reviewed') THEN RAISE EXCEPTION 'Expected review evidence absent'; END IF;
BEGIN UPDATE "OpeningBalanceReview" SET "evidenceJson"='{}' WHERE status='reviewed'; RAISE EXCEPTION 'Opening evidence rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "OpeningBalanceReview" WHERE status='reviewed'; RAISE EXCEPTION 'Opening evidence deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE "AccountCatalogReview" SET "snapshotJson"='{}' WHERE status='reviewed'; RAISE EXCEPTION 'Chart evidence rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "AccountCatalogReview" WHERE status='rejected'; RAISE EXCEPTION 'Chart evidence deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN UPDATE "StatementComparisonReview" SET "evidenceJson"='{}' WHERE status='reviewed'; RAISE EXCEPTION 'Statement evidence rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "StatementComparisonReview" WHERE status='reviewed'; RAISE EXCEPTION 'Statement evidence deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF NOT EXISTS(SELECT 1 FROM "CashCustodyEvidence" WHERE status='exception' AND "varianceP"=-50) THEN RAISE EXCEPTION 'Expected independent custody evidence absent'; END IF;
BEGIN UPDATE "CashCustodyEvidence" SET "observedP"=950 WHERE status='exception'; RAISE EXCEPTION 'Custody evidence rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "CashCustodyEvidence" WHERE status='exception'; RAISE EXCEPTION 'Custody evidence deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
-- The actual API accrual fixture must retain its exact posted journal.
IF NOT EXISTS(SELECT 1 FROM "PayrollAccrualPosting" p JOIN "JournalEntry" j ON j."entryNo"=p."journalEntryNo"
 WHERE p.status='posted' AND p."totalP"=628500 AND j.source='payroll_accrual:'||p."runId") THEN RAISE EXCEPTION 'Expected payroll accrual evidence absent'; END IF;
BEGIN UPDATE "PayrollAccrualPosting" SET "totalP"=1 WHERE status='posted'; RAISE EXCEPTION 'Payroll evidence rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "PayrollAccrualPosting" WHERE status='posted'; RAISE EXCEPTION 'Payroll evidence deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN TRUNCATE "PayrollAccrualPosting"; RAISE EXCEPTION 'Payroll history truncation permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN
 INSERT INTO "PayrollAccrualPosting"(id,period,revision,"runId","catalogReviewId","snapshotHash","totalP","preparedBy",note)
 VALUES('qa-invalid-accrual','2099-01',1,'qa-run','qa-chart',repeat('a',64),100,'qa-maker','Synthetic missing journal');
 UPDATE "PayrollAccrualPosting" SET status='posted',"reviewedBy"='qa-checker',"reviewedAt"=clock_timestamp(),"reviewNote"='Synthetic independent review',"journalEntryNo"='QA-NONEXISTENT-JOURNAL' WHERE id='qa-invalid-accrual';
 RAISE EXCEPTION 'Nonexistent accrual journal accepted';
EXCEPTION WHEN check_violation THEN NULL; END;
IF EXISTS(SELECT 1 FROM "PayrollAccrualPosting" WHERE id='qa-invalid-accrual') THEN RAISE EXCEPTION 'Invalid accrual fixture survived'; END IF;
-- Recorded audit events must remain unchanged even on direct SQL access.
IF NOT EXISTS(SELECT 1 FROM "AuditLog" WHERE action='loan.disburse') THEN RAISE EXCEPTION 'Expected audit fixture absent'; END IF;
BEGIN UPDATE "AuditLog" SET detail='Invalid rewrite' WHERE action='loan.disburse'; RAISE EXCEPTION 'Audit rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN DELETE FROM "AuditLog" WHERE action='loan.disburse'; RAISE EXCEPTION 'Audit deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
BEGIN TRUNCATE "AuditLog"; RAISE EXCEPTION 'Audit truncation permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
IF NOT EXISTS(SELECT 1 FROM "AuditLog" WHERE action='loan.disburse') THEN RAISE EXCEPTION 'Audit fixture missing after mutation denial'; END IF;
SELECT count(*) INTO n FROM "JournalLine" WHERE "entryId"='qa-cutoff-historical';
IF n<>2 OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE id='qa-cutoff-line-a' AND "debitP"=100) THEN RAISE EXCEPTION 'Historical lines changed'; END IF;
END $$;
SQL
 echo 'Historical journal, cutoff, accounting/custody and audit evidence mutation denial passed'
 ;;
*) exit 1;;
esac
