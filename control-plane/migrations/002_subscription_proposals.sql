-- Control-plane only. Versioned proposal prices are not authorization to bill.
CREATE TABLE package_revision (
  catalog_version text NOT NULL,
  plan_id text NOT NULL CHECK (plan_id IN ('free','starter','growth','professional','enterprise')),
  max_branches integer NOT NULL CHECK (max_branches BETWEEN 1 AND 10000),
  monthly_p integer CHECK (monthly_p >= 0),
  client_hosting boolean NOT NULL,
  status text NOT NULL CHECK (status='proposed'),
  PRIMARY KEY (catalog_version,plan_id),
  UNIQUE (catalog_version,plan_id,max_branches),
  CHECK ((plan_id='enterprise')=(monthly_p IS NULL)),
  CHECK (client_hosting=(plan_id='enterprise'))
);
INSERT INTO package_revision VALUES
 ('proposal-2026-11-30-v1','free',1,0,false,'proposed'),
 ('proposal-2026-11-30-v1','starter',3,19900,false,'proposed'),
 ('proposal-2026-11-30-v1','growth',5,39900,false,'proposed'),
 ('proposal-2026-11-30-v1','professional',10,69900,false,'proposed'),
 ('proposal-2026-11-30-v1','enterprise',10000,NULL,true,'proposed');
CREATE FUNCTION reject_package_revision_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Package revisions are immutable' USING ERRCODE='check_violation'; END; $$;
CREATE TRIGGER immutable_package_revision BEFORE UPDATE OR DELETE ON package_revision FOR EACH ROW EXECUTE FUNCTION reject_package_revision_mutation();
ALTER TABLE workspace_request ADD CONSTRAINT request_package_fk FOREIGN KEY (catalog_version,plan_id) REFERENCES package_revision(catalog_version,plan_id);
ALTER TABLE workspace_request ADD CONSTRAINT request_snapshot_unique UNIQUE(id,catalog_version,plan_id);
CREATE TABLE subscription_proposal (
  id uuid PRIMARY KEY,
  workspace_request_id uuid NOT NULL UNIQUE,
  catalog_version text NOT NULL,
  plan_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status='pending_approval'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_request_id,catalog_version,plan_id) REFERENCES workspace_request(id,catalog_version,plan_id),
  FOREIGN KEY (catalog_version,plan_id) REFERENCES package_revision(catalog_version,plan_id)
);
-- This transaction creates a durable request and its matched proposal, never a paid subscription.
-- The caller must use an authorized control-plane connection; no public HTTP endpoint.
CREATE FUNCTION record_workspace_proposal(request_id uuid, proposal_id uuid, requested_slug text, requested_plan text, requested_branch_count integer, requested_hosting text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE existing workspace_request%ROWTYPE; existing_proposal uuid;
BEGIN
 INSERT INTO workspace_request(id,slug,plan_id,catalog_version,requested_branches,hosting)
 VALUES(request_id,requested_slug,requested_plan,'proposal-2026-11-30-v1',requested_branch_count,requested_hosting)
 ON CONFLICT DO NOTHING;
 SELECT * INTO existing FROM workspace_request WHERE id=request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workspace name is already reserved' USING ERRCODE='unique_violation'; END IF;
 IF existing.slug IS DISTINCT FROM requested_slug OR existing.plan_id IS DISTINCT FROM requested_plan OR existing.requested_branches IS DISTINCT FROM requested_branch_count OR existing.hosting IS DISTINCT FROM requested_hosting OR existing.catalog_version<>'proposal-2026-11-30-v1' THEN
   RAISE EXCEPTION 'Request identity conflicts with recorded proposal' USING ERRCODE='check_violation';
 END IF;
 INSERT INTO subscription_proposal(id,workspace_request_id,catalog_version,plan_id) VALUES(proposal_id,request_id,existing.catalog_version,existing.plan_id) ON CONFLICT(workspace_request_id) DO NOTHING;
 SELECT id INTO STRICT existing_proposal FROM subscription_proposal WHERE workspace_request_id=request_id;
 IF existing_proposal IS DISTINCT FROM proposal_id THEN RAISE EXCEPTION 'Proposal identity conflicts with recorded request' USING ERRCODE='check_violation'; END IF;
 RETURN existing_proposal;
END; $$;
REVOKE EXECUTE ON FUNCTION record_workspace_proposal(uuid,uuid,text,text,integer,text) FROM PUBLIC;
