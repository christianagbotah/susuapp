-- Disposable CI fixture only. All changes rolled back, including activated
-- credentials. Never run against a real institutional database.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
 IF current_database()<>'isusu_ci' OR session_user<>'isusu_ci' THEN
  RAISE EXCEPTION 'Isolated MFA fixture required';
 END IF;
END $$;
INSERT INTO "User" (id,name,email,phone,role,"memberSince","passwordHash") VALUES
('mfa-storage-fixture','Synthetic MFA fixture','mfa-storage@fixture.invalid','0240000099','admin','2026-12-15','not-a-login-credential');
DO $$
DECLARE t timestamp(3):='2026-12-15 12:00:00';
 envelope text:=jsonb_build_object('v',1,'kid','fixture_v1','nonce',repeat('A',16),'ciphertext',repeat('B',27),'tag',repeat('C',22))::text;
 proofs text:=(SELECT jsonb_agg(lpad(i::text,64,'0'))::text FROM generate_series(1,10) i);
BEGIN
 BEGIN
  INSERT INTO "MfaCredential"("userId","enrollmentId","state","seedEnvelope","recoveryDigestsJson","pendingExpiresAt","createdAt","updatedAt")
  VALUES('mfa-storage-fixture','12345678-1234-4234-8234-123456789abc','pending','{"plaintext":"invalid"}','[]',t+interval '10 minutes',t,t);
  RAISE EXCEPTION 'unprotected seed accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO "MfaCredential"("userId","enrollmentId","state","seedEnvelope","recoveryDigestsJson","activatedAt","lastAcceptedStep","createdAt","updatedAt")
  VALUES('mfa-storage-fixture','12345678-1234-4234-8234-123456789abc','active',envelope,proofs,t,100,t,t);
  RAISE EXCEPTION 'direct active insertion accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO "MfaCredential"("userId","enrollmentId","state","seedEnvelope","recoveryDigestsJson","revision","pendingExpiresAt","createdAt","updatedAt")
  VALUES('mfa-storage-fixture','12345678-1234-4234-8234-123456789abc','pending',envelope,'[]',2,t+interval '10 minutes',t,t);
  RAISE EXCEPTION 'noninitial reservation revision accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO "MfaCredential"("userId","enrollmentId","state","seedEnvelope","recoveryDigestsJson","pendingExpiresAt","createdAt","updatedAt")
  VALUES('mfa-storage-fixture','12345678-1234-4234-8234-123456789abc','pending',envelope,'[]',t+interval '11 minutes',t,t);
  RAISE EXCEPTION 'invalid reservation window accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO "MfaCredential"("userId","enrollmentId","state","seedEnvelope","recoveryDigestsJson","pendingExpiresAt","createdAt","updatedAt")
 VALUES('mfa-storage-fixture','12345678-1234-4234-8234-123456789abc','pending',envelope,'[]',t+interval '10 minutes',t,t);
 BEGIN
  UPDATE "MfaCredential" SET "enrollmentId"='22345678-1234-4234-8234-123456789abc',"revision"=2,"updatedAt"=t+interval '1 minute' WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'unexpected pending replacement';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE "MfaCredential" SET "state"='active',"revision"=2,"pendingExpiresAt"=NULL,"activatedAt"=t+interval '1 minute',"updatedAt"=t+interval '1 minute',"lastAcceptedStep"=100,
 "recoveryDigestsJson"=proofs WHERE "userId"='mfa-storage-fixture';
 UPDATE "MfaCredential" SET "revision"=3,"lastAcceptedStep"=101,"updatedAt"=t+interval '2 minutes' WHERE "userId"='mfa-storage-fixture';
 UPDATE "MfaCredential" SET "revision"=4,"recoveryDigestsJson"=("recoveryDigestsJson"::jsonb-0)::text,"updatedAt"=t+interval '3 minutes' WHERE "userId"='mfa-storage-fixture';
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5 WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'proof-free revision accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"recoveryDigestsJson"=("recoveryDigestsJson"::jsonb-0-0)::text WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'multiple recovery proof removals accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"lastAcceptedStep"=102,"recoveryDigestsJson"=("recoveryDigestsJson"::jsonb-0)::text WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'simultaneous proof transitions accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"lastAcceptedStep"=100 WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'unexpected replay rollback';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"recoveryDigestsJson"=proofs WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'unexpected recovery reset';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"recoveryDigestsJson"=jsonb_build_array(repeat('0',63)||'2',repeat('0',63)||'2')::text WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'duplicate recovery digest accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"seedEnvelope"=(envelope::jsonb||'{"kid":"other_key"}'::jsonb)::text WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'unapproved key replacement';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MfaCredential" SET "revision"=5,"state"='pending',"pendingExpiresAt"=t+interval '10 minutes',"activatedAt"=NULL,"lastAcceptedStep"=NULL,"recoveryDigestsJson"='[]' WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'unexpected active reset';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  DELETE FROM "MfaCredential" WHERE "userId"='mfa-storage-fixture';
  RAISE EXCEPTION 'unexpected active delete';
 EXCEPTION WHEN check_violation THEN NULL; END;
 -- Test TRUNCATE only inside the disposable transaction.
 BEGIN
  TRUNCATE "MfaCredential";
  RAISE EXCEPTION 'unexpected truncate';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO "AuthSession"(id,"userId","expiresAt","mfaMethod") VALUES('fixture-invalid','mfa-storage-fixture',t+interval '1 hour','totp');
  RAISE EXCEPTION 'incomplete session factor proof accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO "AuthSession"(id,"userId","expiresAt","mfaEnrollmentId","mfaMethod")
 VALUES('fixture-valid','mfa-storage-fixture',t+interval '1 hour','12345678-1234-4234-8234-123456789abc','totp');
 IF NOT EXISTS(SELECT 1 FROM "MfaCredential" WHERE "userId"='mfa-storage-fixture' AND "revision"=4 AND "lastAcceptedStep"=101 AND jsonb_array_length("recoveryDigestsJson"::jsonb)=9) THEN
  RAISE EXCEPTION 'unexpected final proof state';
 END IF;
END $$;
ROLLBACK;
\echo PASS MFA storage invariants, protected envelope, replay/reset/delete/truncate denial and exact single-proof transitions
