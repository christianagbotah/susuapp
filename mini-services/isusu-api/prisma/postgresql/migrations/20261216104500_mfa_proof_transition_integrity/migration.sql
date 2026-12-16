-- Additive guard; retain the original MFA migration and all stored credentials.
-- SQL checks structural state transitions, not cryptographic proof authenticity.
CREATE FUNCTION guard_mfa_single_proof_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE old_count integer; new_count integer;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW."state" IS DISTINCT FROM 'pending' OR NEW."revision" IS DISTINCT FROM 1
   OR NEW."createdAt" IS DISTINCT FROM NEW."updatedAt"
   OR NEW."pendingExpiresAt" IS DISTINCT FROM (NEW."updatedAt" + interval '10 minutes')
  THEN RAISE EXCEPTION 'MFA credential must begin as a reserved enrollment' USING ERRCODE='check_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD."state"='pending' AND NEW."state"='pending' THEN
  IF NEW."pendingExpiresAt" IS DISTINCT FROM (NEW."updatedAt" + interval '10 minutes')
  THEN RAISE EXCEPTION 'Invalid MFA enrollment reservation window' USING ERRCODE='check_violation'; END IF;
 END IF;
 IF OLD."state"='active' AND NEW."state"='active' THEN
  old_count:=jsonb_array_length(OLD."recoveryDigestsJson"::jsonb);
  new_count:=jsonb_array_length(NEW."recoveryDigestsJson"::jsonb);
  IF NOT (
   (NEW."lastAcceptedStep">OLD."lastAcceptedStep" AND NEW."recoveryDigestsJson"::jsonb=OLD."recoveryDigestsJson"::jsonb)
   OR
   (NEW."lastAcceptedStep"=OLD."lastAcceptedStep" AND new_count=old_count-1
    AND OLD."recoveryDigestsJson"::jsonb @> NEW."recoveryDigestsJson"::jsonb)
  ) IS TRUE
  THEN RAISE EXCEPTION 'Exactly one MFA proof transition required' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mfa_single_proof_transition BEFORE INSERT OR UPDATE ON "MfaCredential"
FOR EACH ROW EXECUTE FUNCTION guard_mfa_single_proof_transition();
