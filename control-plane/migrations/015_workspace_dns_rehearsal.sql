-- Non-activating synthetic DNS claim and terminal evidence.
-- No production worker grants. Fixture record identifiers are deliberately segregated.
CREATE TABLE workspace_dns_rehearsal_claim (
 id uuid PRIMARY KEY,
 allocation_id uuid NOT NULL UNIQUE REFERENCES workspace_allocation(id),
 operation text NOT NULL CHECK(operation IN ('create','reconcile')),
 existing_record_id text CHECK(existing_record_id ~ '^fixture-[a-zA-Z0-9_-]{1,100}$'),
 terms_sha text NOT NULL CHECK(terms_sha ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((operation='create' AND existing_record_id IS NULL) OR (operation='reconcile' AND existing_record_id IS NOT NULL))
);
CREATE TABLE workspace_dns_rehearsal_dispatch (
 claim_id uuid PRIMARY KEY REFERENCES workspace_dns_rehearsal_claim(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE workspace_dns_rehearsal_receipt (
 claim_id uuid PRIMARY KEY REFERENCES workspace_dns_rehearsal_claim(id),
 outcome text NOT NULL CHECK(outcome IN ('verified_fixture','review_required')),
 record_id text UNIQUE CHECK(record_id ~ '^fixture-[a-zA-Z0-9_-]{1,100}$'),
 evidence_sha text NOT NULL CHECK(evidence_sha ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((outcome='verified_fixture')=(record_id IS NOT NULL))
);
CREATE TRIGGER immutable_dns_rehearsal_claim BEFORE UPDATE OR DELETE ON workspace_dns_rehearsal_claim FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE TRIGGER immutable_dns_rehearsal_receipt BEFORE UPDATE OR DELETE ON workspace_dns_rehearsal_receipt FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE TRIGGER retain_dns_rehearsal_claim BEFORE TRUNCATE ON workspace_dns_rehearsal_claim FOR EACH STATEMENT EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE TRIGGER retain_dns_rehearsal_receipt BEFORE TRUNCATE ON workspace_dns_rehearsal_receipt FOR EACH STATEMENT EXECUTE FUNCTION reject_dns_intent_mutation();

CREATE FUNCTION claim_workspace_dns_fixture(i uuid,a uuid,w uuid,h text,o text,op text,r text,d text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE prior public.workspace_dns_rehearsal_claim%ROWTYPE;
BEGIN
 PERFORM x.id FROM public.workspace_allocation x JOIN public.workspace_dns_intent n USING(workspace_request_id)
 WHERE x.id=a AND x.workspace_request_id=w AND n.hostname=h AND n.origin=o AND x.status='planned' AND n.state='awaiting_approval' FOR UPDATE OF x;
 IF NOT FOUND THEN RAISE EXCEPTION 'DNS allocation identity mismatch' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO prior FROM public.workspace_dns_rehearsal_claim WHERE allocation_id=a;
 IF FOUND THEN
  IF prior.operation IS DISTINCT FROM op OR prior.existing_record_id IS DISTINCT FROM r OR prior.terms_sha IS DISTINCT FROM d THEN RETURN 'review_required'; END IF;
  RETURN 'already_claimed';
 END IF;
 INSERT INTO public.workspace_dns_rehearsal_claim(id,allocation_id,operation,existing_record_id,terms_sha) VALUES(i,a,op,r,d);
 RETURN 'claimed';
END $$;
CREATE TRIGGER immutable_dns_rehearsal_dispatch BEFORE UPDATE OR DELETE ON workspace_dns_rehearsal_dispatch FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE TRIGGER retain_dns_rehearsal_dispatch BEFORE TRUNCATE ON workspace_dns_rehearsal_dispatch FOR EACH STATEMENT EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE FUNCTION mark_workspace_dns_fixture_dispatch(i uuid,d text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c public.workspace_dns_rehearsal_claim%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM public.workspace_dns_rehearsal_claim WHERE id=i FOR UPDATE;
 IF c.operation<>'create' OR c.terms_sha IS DISTINCT FROM d OR EXISTS(SELECT 1 FROM public.workspace_dns_rehearsal_receipt WHERE claim_id=i) THEN RETURN 'review_required'; END IF;
 INSERT INTO public.workspace_dns_rehearsal_dispatch(claim_id) VALUES(i) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN 'already_dispatched'; END IF;
 RETURN 'dispatch_reserved';
END $$;
CREATE FUNCTION finish_workspace_dns_fixture(i uuid,d text,s text,r text,e text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c public.workspace_dns_rehearsal_claim%ROWTYPE; prior public.workspace_dns_rehearsal_receipt%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM public.workspace_dns_rehearsal_claim WHERE id=i FOR UPDATE;
 IF c.terms_sha IS DISTINCT FROM d OR (s='verified_fixture' AND c.operation='reconcile' AND c.existing_record_id IS DISTINCT FROM r) OR (s='verified_fixture' AND c.operation='create' AND NOT EXISTS(SELECT 1 FROM public.workspace_dns_rehearsal_dispatch WHERE claim_id=i)) THEN RAISE EXCEPTION 'DNS evidence mismatch' USING ERRCODE='check_violation'; END IF;
 INSERT INTO public.workspace_dns_rehearsal_receipt(claim_id,outcome,record_id,evidence_sha) VALUES(i,s,r,e) ON CONFLICT(claim_id) DO NOTHING;
 SELECT * INTO STRICT prior FROM public.workspace_dns_rehearsal_receipt WHERE claim_id=i;
 IF (prior.outcome,prior.record_id,prior.evidence_sha) IS DISTINCT FROM (s,r,e) THEN RAISE EXCEPTION 'DNS receipt conflict' USING ERRCODE='check_violation'; END IF;
 RETURN prior.outcome;
END $$;
REVOKE ALL ON workspace_dns_rehearsal_claim,workspace_dns_rehearsal_dispatch,workspace_dns_rehearsal_receipt FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION mark_workspace_dns_fixture_dispatch(uuid,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION claim_workspace_dns_fixture(uuid,uuid,uuid,text,text,text,text,text),finish_workspace_dns_fixture(uuid,text,text,text,text) FROM PUBLIC;
