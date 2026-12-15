-- Additive isolated MFA storage foundation. No credential or session is
-- created by migration. No existing user or financial record is rewritten.
CREATE FUNCTION mfa_valid_recovery_digests(value text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT CASE WHEN jsonb_typeof(value::jsonb)<>'array' THEN false ELSE
  (SELECT count(*)<=10 AND count(*)=count(DISTINCT x)
   AND coalesce(bool_and(jsonb_typeof(x)='string' AND (x#>>'{}') ~ '^[a-f0-9]{64}
 "userId" TEXT NOT NULL PRIMARY KEY,
 "enrollmentId" TEXT NOT NULL UNIQUE,
 "state" TEXT NOT NULL,
 "seedEnvelope" TEXT NOT NULL,
 "recoveryDigestsJson" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "pendingExpiresAt" TIMESTAMP(3),
 "activatedAt" TIMESTAMP(3),
 "lastAcceptedStep" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT mfa_revision_positive CHECK ("revision">0),
 CONSTRAINT mfa_enrollment_identity CHECK ("enrollmentId" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 CONSTRAINT mfa_envelope_bounded CHECK (length("seedEnvelope") BETWEEN 1 AND 512 AND jsonb_typeof("seedEnvelope"::jsonb)='object'
  AND "seedEnvelope"::jsonb ?& ARRAY['v','kid','nonce','ciphertext','tag']
  AND ("seedEnvelope"::jsonb - ARRAY['v','kid','nonce','ciphertext','tag'])='{}'::jsonb
  AND ("seedEnvelope"::jsonb->'v')='1'::jsonb
  AND jsonb_typeof("seedEnvelope"::jsonb->'kid')='string' AND ("seedEnvelope"::jsonb->>'kid') ~ '^[a-z][a-z0-9_-]{0,31}
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND mfa_valid_recovery_digests("recoveryDigestsJson")),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP IN ('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."seedEnvelope" IS DISTINCT FROM OLD."seedEnvelope"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
),true)
   FROM jsonb_array_elements(value::jsonb) x) END
$$;
CREATE TABLE "MfaCredential" (
 "userId" TEXT NOT NULL PRIMARY KEY,
 "enrollmentId" TEXT NOT NULL UNIQUE,
 "state" TEXT NOT NULL,
 "seedEnvelope" TEXT NOT NULL,
 "recoveryDigestsJson" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "pendingExpiresAt" TIMESTAMP(3),
 "activatedAt" TIMESTAMP(3),
 "lastAcceptedStep" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT mfa_revision_positive CHECK ("revision">0),
 CONSTRAINT mfa_enrollment_identity CHECK ("enrollmentId" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 CONSTRAINT mfa_envelope_bounded CHECK (length("seedEnvelope") BETWEEN 1 AND 512 AND jsonb_typeof("seedEnvelope"::jsonb)='object'),
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();

  AND jsonb_typeof("seedEnvelope"::jsonb->'nonce')='string' AND ("seedEnvelope"::jsonb->>'nonce') ~ '^[A-Za-z0-9_-]{16}
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
),true)
   FROM jsonb_array_elements(value::jsonb) x) END
$;
CREATE TABLE "MfaCredential" (
 "userId" TEXT NOT NULL PRIMARY KEY,
 "enrollmentId" TEXT NOT NULL UNIQUE,
 "state" TEXT NOT NULL,
 "seedEnvelope" TEXT NOT NULL,
 "recoveryDigestsJson" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "pendingExpiresAt" TIMESTAMP(3),
 "activatedAt" TIMESTAMP(3),
 "lastAcceptedStep" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT mfa_revision_positive CHECK ("revision">0),
 CONSTRAINT mfa_enrollment_identity CHECK ("enrollmentId" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 CONSTRAINT mfa_envelope_bounded CHECK (length("seedEnvelope") BETWEEN 1 AND 512 AND jsonb_typeof("seedEnvelope"::jsonb)='object'),
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();

  AND jsonb_typeof("seedEnvelope"::jsonb->'ciphertext')='string' AND ("seedEnvelope"::jsonb->>'ciphertext') ~ '^[A-Za-z0-9_-]{27}
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
),true)
   FROM jsonb_array_elements(value::jsonb) x) END
$;
CREATE TABLE "MfaCredential" (
 "userId" TEXT NOT NULL PRIMARY KEY,
 "enrollmentId" TEXT NOT NULL UNIQUE,
 "state" TEXT NOT NULL,
 "seedEnvelope" TEXT NOT NULL,
 "recoveryDigestsJson" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "pendingExpiresAt" TIMESTAMP(3),
 "activatedAt" TIMESTAMP(3),
 "lastAcceptedStep" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT mfa_revision_positive CHECK ("revision">0),
 CONSTRAINT mfa_enrollment_identity CHECK ("enrollmentId" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 CONSTRAINT mfa_envelope_bounded CHECK (length("seedEnvelope") BETWEEN 1 AND 512 AND jsonb_typeof("seedEnvelope"::jsonb)='object'),
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();

  AND jsonb_typeof("seedEnvelope"::jsonb->'tag')='string' AND ("seedEnvelope"::jsonb->>'tag') ~ '^[A-Za-z0-9_-]{22}
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
),true)
   FROM jsonb_array_elements(value::jsonb) x) END
$;
CREATE TABLE "MfaCredential" (
 "userId" TEXT NOT NULL PRIMARY KEY,
 "enrollmentId" TEXT NOT NULL UNIQUE,
 "state" TEXT NOT NULL,
 "seedEnvelope" TEXT NOT NULL,
 "recoveryDigestsJson" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "pendingExpiresAt" TIMESTAMP(3),
 "activatedAt" TIMESTAMP(3),
 "lastAcceptedStep" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT mfa_revision_positive CHECK ("revision">0),
 CONSTRAINT mfa_enrollment_identity CHECK ("enrollmentId" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 CONSTRAINT mfa_envelope_bounded CHECK (length("seedEnvelope") BETWEEN 1 AND 512 AND jsonb_typeof("seedEnvelope"::jsonb)='object'),
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
),
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
),true)
   FROM jsonb_array_elements(value::jsonb) x) END
$;
CREATE TABLE "MfaCredential" (
 "userId" TEXT NOT NULL PRIMARY KEY,
 "enrollmentId" TEXT NOT NULL UNIQUE,
 "state" TEXT NOT NULL,
 "seedEnvelope" TEXT NOT NULL,
 "recoveryDigestsJson" TEXT NOT NULL,
 "revision" INTEGER NOT NULL DEFAULT 1,
 "pendingExpiresAt" TIMESTAMP(3),
 "activatedAt" TIMESTAMP(3),
 "lastAcceptedStep" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT mfa_revision_positive CHECK ("revision">0),
 CONSTRAINT mfa_enrollment_identity CHECK ("enrollmentId" ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 CONSTRAINT mfa_envelope_bounded CHECK (length("seedEnvelope") BETWEEN 1 AND 512 AND jsonb_typeof("seedEnvelope"::jsonb)='object'),
 CONSTRAINT mfa_recovery_bounded CHECK (length("recoveryDigestsJson")<=1024 AND jsonb_typeof("recoveryDigestsJson"::jsonb)='array' AND jsonb_array_length("recoveryDigestsJson"::jsonb)<=10),
 CONSTRAINT mfa_state_shape CHECK (
 ("state"='pending' AND "pendingExpiresAt" IS NOT NULL AND "pendingExpiresAt">"updatedAt" AND "activatedAt" IS NULL AND "lastAcceptedStep" IS NULL AND "recoveryDigestsJson"='[]')
 OR
 ("state"='active' AND "pendingExpiresAt" IS NULL AND "activatedAt" IS NOT NULL AND "activatedAt">="createdAt" AND "activatedAt"<="updatedAt" AND "lastAcceptedStep" IS NOT NULL AND "lastAcceptedStep">=0)
 ),
 CONSTRAINT mfa_update_time CHECK ("updatedAt">="createdAt")
);
-- Active credentials cannot be silently disabled or replaced. A separately
-- authorized recovery and factor-reset workflow is required before launch.
CREATE FUNCTION guard_mfa_credential_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'MFA credential deletion not commissioned' USING ERRCODE='check_violation';
 END IF;
 IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
 OR NEW."revision"::bigint<>OLD."revision"::bigint+1 OR NEW."updatedAt"<OLD."updatedAt" THEN
  RAISE EXCEPTION 'Invalid MFA credential revision' USING ERRCODE='check_violation';
 END IF;
 IF OLD."state"='active' THEN
  IF NEW."state"<>'active' OR NEW."enrollmentId" IS DISTINCT FROM OLD."enrollmentId"
   OR NEW."activatedAt" IS DISTINCT FROM OLD."activatedAt"
   OR NEW."lastAcceptedStep"<OLD."lastAcceptedStep"
   OR NOT (OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)>jsonb_array_length(OLD."recoveryDigestsJson"::jsonb)
  THEN RAISE EXCEPTION 'MFA proof rollback or unapproved reset' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='active' THEN
  IF OLD."enrollmentId" IS DISTINCT FROM NEW."enrollmentId" OR OLD."seedEnvelope" IS DISTINCT FROM NEW."seedEnvelope"
   OR OLD."pendingExpiresAt"<=NEW."activatedAt"
   OR jsonb_array_length(NEW."recoveryDigestsJson"::jsonb)<>10
  THEN RAISE EXCEPTION 'MFA enrollment evidence not current' USING ERRCODE='check_violation'; END IF;
 ELSIF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF OLD."pendingExpiresAt">NEW."updatedAt" OR NEW."enrollmentId"=OLD."enrollmentId" THEN
   RAISE EXCEPTION 'Pending MFA enrollment still reserved' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_credential_transition BEFORE UPDATE OR DELETE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_credential_transition();
CREATE TRIGGER guard_mfa_credential_truncate BEFORE TRUNCATE ON "MfaCredential"
FOR EACH STATEMENT EXECUTE FUNCTION guard_mfa_credential_transition();
