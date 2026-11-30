-- Synthetic-only provisioning evidence. Not production approval, DNS authority or subscription activation.
CREATE TABLE workspace_rehearsal_attempt (
 id uuid PRIMARY KEY,
 allocation_id uuid NOT NULL REFERENCES workspace_allocation(id),
 stage integer NOT NULL CHECK(stage BETWEEN 1 AND 6),
 purpose text NOT NULL DEFAULT 'synthetic_rehearsal' CHECK(purpose='synthetic_rehearsal'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(allocation_id,stage)
);
CREATE TABLE workspace_rehearsal_result (
 attempt_id uuid PRIMARY KEY REFERENCES workspace_rehearsal_attempt(id),
 outcome text NOT NULL CHECK(outcome IN ('verified_fixture','review_required')),
 evidence_sha text NOT NULL CHECK(evidence_sha ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER immutable_rehearsal_attempt BEFORE UPDATE OR DELETE ON workspace_rehearsal_attempt FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE TRIGGER immutable_rehearsal_result BEFORE UPDATE OR DELETE ON workspace_rehearsal_result FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE FUNCTION claim_workspace_rehearsal_step(new_attempt_id uuid, requested_allocation uuid, requested_stage integer) RETURNS text LANGUAGE plpgsql AS $$
DECLARE prior workspace_rehearsal_attempt%ROWTYPE; terminal text;
BEGIN
 IF requested_stage IS NULL OR requested_stage NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'Invalid rehearsal stage' USING ERRCODE='check_violation'; END IF;
 PERFORM id FROM workspace_allocation WHERE id=requested_allocation FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown allocation' USING ERRCODE='foreign_key_violation'; END IF;
 IF requested_stage>1 AND (SELECT count(*) FROM workspace_rehearsal_attempt a JOIN workspace_rehearsal_result r ON r.attempt_id=a.id WHERE a.allocation_id=requested_allocation AND a.stage<requested_stage AND r.outcome='verified_fixture')<>requested_stage-1 THEN RETURN 'dependency_unverified'; END IF;
 SELECT * INTO prior FROM workspace_rehearsal_attempt WHERE allocation_id=requested_allocation AND stage=requested_stage;
 IF FOUND THEN
   SELECT outcome INTO terminal FROM workspace_rehearsal_result WHERE attempt_id=prior.id;
   RETURN COALESCE(terminal,'attempt_unresolved');
 END IF;
 INSERT INTO workspace_rehearsal_attempt(id,allocation_id,stage) VALUES(new_attempt_id,requested_allocation,requested_stage);
 RETURN 'claimed';
END; $$;
CREATE FUNCTION finish_workspace_rehearsal_step(existing_attempt_id uuid, result_outcome text, result_sha text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE prior workspace_rehearsal_result%ROWTYPE;
BEGIN
 PERFORM id FROM workspace_rehearsal_attempt WHERE id=existing_attempt_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown attempt' USING ERRCODE='foreign_key_violation'; END IF;
 INSERT INTO workspace_rehearsal_result(attempt_id,outcome,evidence_sha) VALUES(existing_attempt_id,result_outcome,result_sha) ON CONFLICT(attempt_id) DO NOTHING;
 SELECT * INTO STRICT prior FROM workspace_rehearsal_result WHERE attempt_id=existing_attempt_id;
 IF prior.outcome IS DISTINCT FROM result_outcome OR prior.evidence_sha IS DISTINCT FROM result_sha THEN RAISE EXCEPTION 'Attempt evidence conflict' USING ERRCODE='check_violation'; END IF;
 RETURN prior.outcome;
END; $$;
REVOKE ALL ON workspace_rehearsal_attempt,workspace_rehearsal_result FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION claim_workspace_rehearsal_step(uuid,uuid,integer),finish_workspace_rehearsal_step(uuid,text,text) FROM PUBLIC;
