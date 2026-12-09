#!/usr/bin/env bash
# Disposable GitHub PostgreSQL service only; synthetic data, no production DB.
set -euo pipefail
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${ISUSU_POSTGRES_CI_CONTAINER:-} =~ ^[a-f0-9]{12,64}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
psql_ci(){ docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U isusu_ci -d isusu_ci "$@"; }
case "${1:-}" in
prepare)
  psql_ci <<'SQL'
BEGIN;
INSERT INTO "User"(id,name,email,phone,role,"memberSince","passwordHash")
VALUES('qa-payment-user','QA Payment Member','qa-payment@example.invalid','+233000000001','customer','2026-12-04','synthetic-only');
INSERT INTO "Wallet"(id,"userId",type,"balanceP",currency,"isDefault",status)
VALUES('qa-payment-wallet','qa-payment-user','main',10000,'GHS',true,'active');
INSERT INTO "PaymentIntent"(id,reference,"clientReference",provider,mode,direction,purpose,"userId","walletId","requestedByUserId","amountP","feeP","totalP",currency,status,network,"phoneLast4","idempotencyKey","requestHash","updatedAt")
VALUES('qa-payment-intent','ISUPAYQA000001','ISUPAYQA000001','hubtel','sandbox','collection','wallet_deposit','qa-payment-user','qa-payment-wallet','qa-payment-user',1000,0,1000,'GHS','pending','MTN','0001','qa-payment-idempotency-0001',repeat('a',64),clock_timestamp());
INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","providerReference","providerStatus","providerAmountP","providerCurrency","payloadHash","signatureStatus","statusCheckStatus","receivedAt",attempts)
VALUES('qa-payment-event','qa-payment-intent','hubtel',repeat('c',64),'collection.status','ISUPAYQA000001','hubtel-tx-qa','Paid',1000,'GHS',repeat('b',64),'not_supported','pending',clock_timestamp(),0);
UPDATE "PaymentIntent" SET status='processing',"providerReference"='hubtel-tx-qa',"providerMessage"='Synthetic provider acceptance',"lastProviderCheckAt"=clock_timestamp(),"updatedAt"=clock_timestamp() WHERE id='qa-payment-intent';
UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='verified',"processedAt"=clock_timestamp(),attempts=1 WHERE id='qa-payment-event';
UPDATE "Wallet" SET "balanceP"=11000 WHERE id='qa-payment-wallet';
INSERT INTO "Txn"(id,"userId",type,"amountP",currency,status,date,description,reference,category,"balanceAfterP")
VALUES('qa-payment-txn','qa-payment-user','deposit',1000,'GHS','completed',clock_timestamp(),'Synthetic Hubtel wallet deposit','PAYMENT-ISUPAYQA000001','Wallet',11000);
INSERT INTO "JournalEntry"(id,"entryNo",date,memo,"postedBy",source)
VALUES('qa-payment-journal','JV-PAYMENT-QA',clock_timestamp(),'Synthetic verified wallet deposit','QA','wallet_deposit:ISUPAYQA000001');
INSERT INTO "JournalLine"(id,"entryId",account,"debitP","creditP",memo)
VALUES('qa-payment-line-debit','qa-payment-journal','1020 Mobile money settlement float',1000,0,'Synthetic provider receipt'),
      ('qa-payment-line-credit','qa-payment-journal','2030 Member Wallet Liability',0,1000,'Synthetic member wallet credit');
INSERT INTO "PaymentSettlement"(id,"paymentIntentId","userId","walletId","amountP","feeP","totalP","txnReference","journalEntryNo")
VALUES('qa-payment-settlement','qa-payment-intent','qa-payment-user','qa-payment-wallet',1000,0,1000,'PAYMENT-ISUPAYQA000001','JV-PAYMENT-QA');
UPDATE "PaymentIntent" SET status='success',"settledAt"=clock_timestamp(),"updatedAt"=clock_timestamp() WHERE id='qa-payment-intent';
INSERT INTO "PaymentIntent"(id,reference,"clientReference",provider,mode,direction,purpose,"userId","walletId","requestedByUserId","amountP","feeP","totalP",currency,status,"idempotencyKey","requestHash","updatedAt")
VALUES('qa-payment-pending','ISUPAYQA000002','ISUPAYQA000002','hubtel','sandbox','collection','wallet_deposit','qa-payment-user','qa-payment-wallet','qa-payment-user',2000,0,2000,'GHS','pending','qa-payment-idempotency-0002',repeat('d',64),clock_timestamp());
UPDATE "PaymentIntent" SET status='processing',"providerReference"='hubtel-tx-pending',"updatedAt"=clock_timestamp() WHERE id='qa-payment-pending';
COMMIT;
SQL
  ;;
verify)
  psql_ci <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM "PaymentIntent" i JOIN "PaymentSettlement" s ON s."paymentIntentId"=i.id JOIN "Txn" t ON t.reference=s."txnReference" JOIN "JournalEntry" j ON j."entryNo"=s."journalEntryNo" WHERE i.id='qa-payment-intent' AND i.status='success' AND i."settledAt" IS NOT NULL AND s."amountP"=1000 AND t."balanceAfterP"=11000 AND j.source='wallet_deposit:'||i.reference) THEN RAISE EXCEPTION 'Expected durable payment settlement fixture absent'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "PaymentProviderEvent" WHERE id='qa-payment-event' AND "statusCheckStatus"='verified' AND "providerAmountP"=1000 AND "providerCurrency"='GHS') THEN RAISE EXCEPTION 'Verified provider amount evidence missing'; END IF;
  BEGIN UPDATE "PaymentIntent" SET "amountP"=1 WHERE id='qa-payment-intent'; RAISE EXCEPTION 'Payment amount rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE "PaymentIntent" SET status='processing' WHERE id='qa-payment-intent'; RAISE EXCEPTION 'Successful payment status regression permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE "PaymentIntent" SET "providerReference"='hubtel-tx-replaced' WHERE id='qa-payment-intent'; RAISE EXCEPTION 'Payment provider reference replacement permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN DELETE FROM "PaymentIntent" WHERE id='qa-payment-intent'; RAISE EXCEPTION 'Payment intent deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN TRUNCATE "PaymentIntent", "PaymentProviderEvent", "PaymentSettlement", "PaymentRefundReview", "PaystackCallbackEvidence", "PaymentRefundSettlement"; RAISE EXCEPTION 'Payment intent truncation permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN TRUNCATE "PaystackCallbackEvidence"; RAISE EXCEPTION 'Callback evidence truncation permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO "PaystackCallbackEvidence"(id,"paymentIntentId","clientReference","amountP",currency,"payloadHash") VALUES('qa-foreign-callback','qa-payment-pending','ISUPAYQA000002',2000,'GHS',repeat('a',64)); RAISE EXCEPTION 'Hubtel intent accepted Paystack evidence'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE "PaymentProviderEvent" SET "payloadHash"=repeat('e',64) WHERE id='qa-payment-event'; RAISE EXCEPTION 'Provider event payload rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='pending' WHERE id='qa-payment-event'; RAISE EXCEPTION 'Verified provider event status regression permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN DELETE FROM "PaymentProviderEvent" WHERE id='qa-payment-event'; RAISE EXCEPTION 'Provider event deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN TRUNCATE "PaymentProviderEvent"; RAISE EXCEPTION 'Provider event truncation permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE "PaymentSettlement" SET "amountP"=1 WHERE id='qa-payment-settlement'; RAISE EXCEPTION 'Settlement rewrite permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN DELETE FROM "PaymentSettlement" WHERE id='qa-payment-settlement'; RAISE EXCEPTION 'Settlement deletion permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN TRUNCATE "PaymentSettlement"; RAISE EXCEPTION 'Settlement truncation permitted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE "PaymentIntent" SET status='success',"settledAt"=clock_timestamp(),"updatedAt"=clock_timestamp() WHERE id='qa-payment-pending'; RAISE EXCEPTION 'Unsettled provider confirmation accepted as success'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentIntent"(id,reference,"clientReference",provider,mode,direction,purpose,"userId","walletId","amountP","feeP","totalP",currency,status,"idempotencyKey","requestHash","updatedAt")
    VALUES('qa-payment-invalid-initial','ISUPAYQA000003','ISUPAYQA000003','hubtel','sandbox','collection','wallet_deposit','qa-payment-user','qa-payment-wallet',1000,0,1000,'GHS','success','qa-payment-idempotency-0003',repeat('f',64),clock_timestamp());
    RAISE EXCEPTION 'Payment intent accepted non-pending initial status';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentIntent"(id,reference,"clientReference",provider,mode,direction,purpose,"userId","walletId","amountP","feeP","totalP",currency,status,"idempotencyKey","requestHash","updatedAt")
    VALUES('qa-payment-duplicate-key','ISUPAYQA000004','ISUPAYQA000004','hubtel','sandbox','collection','wallet_deposit','qa-payment-user','qa-payment-wallet',1000,0,1000,'GHS','pending','qa-payment-idempotency-0001',repeat('1',64),clock_timestamp());
    RAISE EXCEPTION 'Duplicate user idempotency key accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","payloadHash")
    VALUES('qa-payment-event-mismatch','qa-payment-intent','paystack',repeat('2',64),'collection.status','WRONGREFERENCE',repeat('3',64));
    RAISE EXCEPTION 'Mismatched provider event accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentSettlement"(id,"paymentIntentId","userId","walletId","amountP","feeP","totalP","txnReference","journalEntryNo")
    VALUES('qa-payment-settlement-mismatch','qa-payment-pending','qa-payment-user','qa-payment-wallet',1999,0,1999,'NO-TXN','NO-JOURNAL');
    RAISE EXCEPTION 'Mismatched payment settlement accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- A non-successful intent cannot carry a settlement timestamp.
  BEGIN UPDATE "PaymentIntent" SET "settledAt"=clock_timestamp() WHERE id='qa-payment-pending'; RAISE EXCEPTION 'Unsettled intent accepted a settlement timestamp'; EXCEPTION WHEN check_violation THEN NULL; END;
  -- Verified evidence needs an identified provider transaction, completed check and acceptable signature evidence.
  INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","providerReference","providerStatus","providerAmountP","providerCurrency","payloadHash","signatureStatus")
  VALUES('qa-payment-event-invalid-proof','qa-payment-pending','hubtel',repeat('4',64),'collection.status','ISUPAYQA000002','hubtel-tx-pending','Paid',2000,'GHS',repeat('5',64),'invalid');
  BEGIN UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='verified',"processedAt"=clock_timestamp(),attempts=1 WHERE id='qa-payment-event-invalid-proof'; RAISE EXCEPTION 'Invalid signature accepted as verified'; EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","providerReference","providerStatus","providerAmountP","providerCurrency","payloadHash","signatureStatus")
  VALUES('qa-payment-event-incomplete-proof','qa-payment-pending','hubtel',repeat('6',64),'collection.status','ISUPAYQA000002','hubtel-tx-pending','Paid',2000,'GHS',repeat('7',64),'not_supported');
  BEGIN UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='verified' WHERE id='qa-payment-event-incomplete-proof'; RAISE EXCEPTION 'Incomplete status check accepted as verified'; EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","providerReference","providerStatus","providerAmountP","providerCurrency","payloadHash","signatureStatus")
  VALUES('qa-payment-event-reference-mismatch','qa-payment-pending','hubtel',repeat('8',64),'collection.status','ISUPAYQA000002','different-provider-reference','Paid',2000,'GHS',repeat('9',64),'not_supported');
  BEGIN UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='verified',"processedAt"=clock_timestamp(),attempts=1 WHERE id='qa-payment-event-reference-mismatch'; RAISE EXCEPTION 'Foreign provider reference accepted as verified'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentIntent"(id,reference,"clientReference",provider,mode,direction,purpose,"userId","walletId","amountP","feeP","totalP",currency,status,"idempotencyKey","requestHash","updatedAt")
    VALUES('qa-payment-direction-denied','ISUPAYQA000005','ISUPAYQA000005','hubtel','sandbox','collection','loan_disbursement','qa-payment-user','qa-payment-wallet',1000,0,1000,'GHS','pending','qa-payment-idempotency-0005',repeat('4',64),clock_timestamp());
    RAISE EXCEPTION 'Collection accepted disbursement purpose'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentIntent"(id,reference,"clientReference",provider,mode,direction,purpose,"userId","walletId","amountP","feeP","totalP",currency,status,"idempotencyKey","requestHash","updatedAt")
    SELECT 'qa-payment-owner-denied','ISUPAYQA000006','ISUPAYQA000006','hubtel','sandbox','collection','wallet_deposit',u.id,'qa-payment-wallet',1000,0,1000,'GHS','pending','qa-payment-idempotency-0006',repeat('5',64),clock_timestamp()
    FROM "User" u WHERE u.role='customer' AND u.id<>'qa-payment-user' LIMIT 1;
    RAISE EXCEPTION 'Collection accepted foreign wallet'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","providerReference","providerStatus","providerAmountP","providerCurrency","payloadHash","signatureStatus")
    VALUES('qa-event-economic-mismatch','qa-payment-pending','hubtel',repeat('a',63)||'1','collection.status','ISUPAYQA000002','hubtel-tx-pending','Paid',2001,'GHS',repeat('a',63)||'2','not_supported');
    UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='verified',"processedAt"=clock_timestamp(),attempts=1 WHERE id='qa-event-economic-mismatch';
    RAISE EXCEPTION 'Wrong amount accepted as verified'; EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- Full otherwise-valid settlement, intentionally omit intent success.
  -- Forcing the deferred constraints must reject it and roll back the subtransaction.
  BEGIN
    INSERT INTO "PaymentProviderEvent"(id,"paymentIntentId",provider,"dedupeKey","eventType","clientReference","providerReference","providerStatus","providerAmountP","providerCurrency","payloadHash","signatureStatus")
    VALUES('qa-event-orphan-settlement','qa-payment-pending','hubtel',repeat('a',63)||'3','collection.status','ISUPAYQA000002','hubtel-tx-pending','Paid',2000,'GHS',repeat('a',63)||'4','not_supported');
    UPDATE "PaymentProviderEvent" SET "statusCheckStatus"='verified',"processedAt"=clock_timestamp(),attempts=1 WHERE id='qa-event-orphan-settlement';
    UPDATE "Wallet" SET "balanceP"=13000 WHERE id='qa-payment-wallet';
    INSERT INTO "Txn"(id,"userId",type,"amountP",currency,status,date,description,reference,category,"balanceAfterP")
    VALUES('qa-orphan-txn','qa-payment-user','deposit',2000,'GHS','completed',clock_timestamp(),'Synthetic orphan test','PAYMENT-ISUPAYQA000002','Wallet',13000);
    INSERT INTO "JournalEntry"(id,"entryNo",date,memo,"postedBy",source)
    VALUES('qa-orphan-journal','JV-PAYMENT-ORPHAN',clock_timestamp(),'Synthetic orphan test','QA','wallet_deposit:ISUPAYQA000002');
    INSERT INTO "JournalLine"(id,"entryId",account,"debitP","creditP",memo)
    VALUES('qa-orphan-debit','qa-orphan-journal','1020 Mobile money settlement float',2000,0,'Synthetic receipt'),
          ('qa-orphan-credit','qa-orphan-journal','2030 Member Wallet Liability',0,2000,'Synthetic wallet');
    INSERT INTO "PaymentSettlement"(id,"paymentIntentId","userId","walletId","amountP","feeP","totalP","txnReference","journalEntryNo")
    VALUES('qa-orphan-settlement','qa-payment-pending','qa-payment-user','qa-payment-wallet',2000,0,2000,'PAYMENT-ISUPAYQA000002','JV-PAYMENT-ORPHAN');
    SET CONSTRAINTS payment_settlement_commit_pair IMMEDIATE;
    RAISE EXCEPTION 'Orphan settlement accepted at commit';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM<>'Payment success and settlement must commit together' THEN RAISE; END IF;
  END;
  IF EXISTS(SELECT 1 FROM "PaymentSettlement" WHERE id='qa-orphan-settlement') OR EXISTS(SELECT 1 FROM "Txn" WHERE id='qa-orphan-txn') OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE id='qa-orphan-journal') OR (SELECT "balanceP" FROM "Wallet" WHERE id='qa-payment-wallet')<>11000 THEN RAISE EXCEPTION 'Rejected settlement leaked financial effects'; END IF;
  -- Staff review records do not affect the original successful settlement, wallet or journals.
  INSERT INTO "PaymentRefundReview"(id,"paymentIntentId","requestId","amountP","reasonCode","preparedBy")
    SELECT 'qa-refund-partial','qa-payment-intent','qa-refund-review-0001',400,'customer_request',id FROM "User" WHERE role='admin' ORDER BY id LIMIT 1;
  IF NOT EXISTS(SELECT 1 FROM "PaymentRefundReview" WHERE id='qa-refund-partial' AND status='pending') THEN RAISE EXCEPTION 'Refund review fixture missing'; END IF;
  BEGIN
    INSERT INTO "PaymentRefundReview"(id,"paymentIntentId","requestId","amountP","reasonCode","preparedBy")
      SELECT 'qa-refund-overcap','qa-payment-intent','qa-refund-review-0002',601,'incorrect_amount',id FROM "User" WHERE role='admin' ORDER BY id LIMIT 1;
    RAISE EXCEPTION 'Refund proposal exceeded original payment'; EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE "PaymentRefundReview" SET status='reviewed',"reviewedBy"="preparedBy","reviewedAt"=clock_timestamp(),"decisionCode"='evidence_reviewed' WHERE id='qa-refund-partial';
    RAISE EXCEPTION 'Self review accepted'; EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE "PaymentRefundReview" SET status='reviewed',"reviewedBy"=(SELECT id FROM "User" WHERE role='accountant' ORDER BY id LIMIT 1),"reviewedAt"=clock_timestamp(),"decisionCode"='evidence_reviewed' WHERE id='qa-refund-partial';
  IF NOT EXISTS(SELECT 1 FROM "PaymentRefundReview" WHERE id='qa-refund-partial' AND status='reviewed') THEN RAISE EXCEPTION 'Independent review missing'; END IF;
  BEGIN UPDATE "PaymentRefundReview" SET "amountP"=1 WHERE id='qa-refund-partial'; RAISE EXCEPTION 'Review amount rewrite accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN DELETE FROM "PaymentRefundReview" WHERE id='qa-refund-partial'; RAISE EXCEPTION 'Refund history deletion accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN TRUNCATE "PaymentRefundReview", "PaymentRefundSettlement"; RAISE EXCEPTION 'Refund history truncation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO "PaymentRefundReview"(id,"paymentIntentId","requestId","amountP","reasonCode","preparedBy")
      SELECT 'qa-refund-unsettled','qa-payment-pending','qa-refund-review-0003',100,'customer_request',id FROM "User" WHERE role='admin' ORDER BY id LIMIT 1;
    RAISE EXCEPTION 'Unsettled collection accepted'; EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT "balanceP" FROM "Wallet" WHERE id='qa-payment-wallet')<>11000 OR NOT EXISTS(SELECT 1 FROM "PaymentIntent" WHERE id='qa-payment-intent' AND status='success') OR EXISTS(SELECT 1 FROM "PaymentRefundReview" WHERE id IN ('qa-refund-unsettled','qa-refund-overcap')) THEN RAISE EXCEPTION 'Refund review changed original settlement or leaked invalid record'; END IF;
  IF EXISTS(SELECT 1 FROM "PaymentSettlement" WHERE id='qa-payment-settlement-mismatch') THEN RAISE EXCEPTION 'Invalid settlement fixture survived'; END IF;
END $$;
SQL
  echo 'Payment intent idempotency, provider-event evidence, wallet settlement and SQL mutation denial passed'
  ;;
*) exit 1;;
esac
