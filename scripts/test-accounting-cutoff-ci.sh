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
SELECT count(*) INTO n FROM "JournalLine" WHERE "entryId"='qa-cutoff-historical';
IF n<>2 OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE id='qa-cutoff-line-a' AND "debitP"=100) THEN RAISE EXCEPTION 'Historical lines changed'; END IF;
END $$;
SQL
 echo 'Historical journal and cutoff mutation denial passed'
 ;;
*) exit 1;;
esac
