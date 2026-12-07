-- Dedicated SaaS control plane only. Records DNS intent, not authority to modify a zone.
ALTER TABLE workspace_request ADD CONSTRAINT workspace_slug_hosting_identity UNIQUE(id,slug,hosting);
CREATE TABLE workspace_dns_intent (
 id uuid PRIMARY KEY,
 workspace_request_id uuid NOT NULL UNIQUE,
 slug text NOT NULL,
 hosting text NOT NULL DEFAULT 'managed' CHECK (hosting='managed'),
 hostname text GENERATED ALWAYS AS (slug||'-isusu.lightworldtech.com') STORED UNIQUE,
 origin text NOT NULL DEFAULT 'isusu-origin.lightworldtech.com' CHECK (origin='isusu-origin.lightworldtech.com'),
 state text NOT NULL DEFAULT 'awaiting_approval' CHECK (state='awaiting_approval'),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_request_id,slug,hosting) REFERENCES workspace_request(id,slug,hosting),
 FOREIGN KEY(workspace_request_id) REFERENCES subscription_proposal(workspace_request_id)
);
CREATE FUNCTION reject_dns_intent_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'DNS intent is immutable' USING ERRCODE='check_violation'; END; $$;
CREATE TRIGGER immutable_dns_intent BEFORE UPDATE OR DELETE ON workspace_dns_intent FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE FUNCTION record_dns_intent(intent_id uuid, request_id uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE req workspace_request%ROWTYPE; existing_id uuid;
BEGIN
 SELECT * INTO STRICT req FROM workspace_request WHERE id=request_id FOR UPDATE;
 IF req.hosting<>'managed' THEN RAISE EXCEPTION 'Managed DNS not applicable' USING ERRCODE='check_violation'; END IF;
 INSERT INTO workspace_dns_intent(id,workspace_request_id,slug,hosting) VALUES(intent_id,req.id,req.slug,req.hosting) ON CONFLICT(workspace_request_id) DO NOTHING;
 SELECT id INTO STRICT existing_id FROM workspace_dns_intent WHERE workspace_request_id=req.id;
 IF existing_id IS DISTINCT FROM intent_id THEN RAISE EXCEPTION 'DNS intent identity conflict' USING ERRCODE='check_violation'; END IF;
 RETURN existing_id;
END; $$;
REVOKE EXECUTE ON FUNCTION record_dns_intent(uuid,uuid) FROM PUBLIC;
