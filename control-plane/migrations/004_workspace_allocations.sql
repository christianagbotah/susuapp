-- Durable allocation proposals, not a live deployment or activation authority.
CREATE TABLE workspace_allocation (
 id uuid PRIMARY KEY,
 workspace_request_id uuid NOT NULL UNIQUE REFERENCES workspace_dns_intent(workspace_request_id),
 release_sha text NOT NULL CHECK (release_sha ~ '^[a-f0-9]{40}$'),
 status text NOT NULL DEFAULT 'planned' CHECK (status='planned'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE workspace_port_reservation (
 port integer PRIMARY KEY CHECK (port BETWEEN 20000 AND 29999),
 allocation_id uuid NOT NULL REFERENCES workspace_allocation(id),
 service text NOT NULL CHECK (service IN ('web','api')),
 UNIQUE (allocation_id,service)
);
CREATE TRIGGER immutable_workspace_allocation BEFORE UPDATE OR DELETE ON workspace_allocation FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE TRIGGER immutable_workspace_port BEFORE UPDATE OR DELETE ON workspace_port_reservation FOR EACH ROW EXECUTE FUNCTION reject_dns_intent_mutation();
CREATE FUNCTION record_workspace_allocation(new_allocation_id uuid, request_id uuid, release_commit text, requested_web_port integer, requested_api_port integer) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE existing workspace_allocation%ROWTYPE; existing_web integer; existing_api integer;
BEGIN
 IF requested_web_port IS NULL OR requested_api_port IS NULL OR requested_web_port=requested_api_port THEN RAISE EXCEPTION 'Distinct ports required' USING ERRCODE='check_violation'; END IF;
 PERFORM id FROM workspace_request WHERE id=request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown workspace request' USING ERRCODE='foreign_key_violation'; END IF;
 INSERT INTO workspace_allocation(id,workspace_request_id,release_sha) VALUES(new_allocation_id,request_id,release_commit) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT existing FROM workspace_allocation WHERE workspace_request_id=request_id;
 IF existing.id IS DISTINCT FROM new_allocation_id OR existing.release_sha IS DISTINCT FROM release_commit THEN RAISE EXCEPTION 'Allocation identity conflict' USING ERRCODE='check_violation'; END IF;
 -- Global ordering prevents port-pair lock inversion across concurrent requests.
 INSERT INTO workspace_port_reservation(port,allocation_id,service)
 SELECT x.port,existing.id,x.service FROM (VALUES(requested_web_port,'web'),(requested_api_port,'api')) AS x(port,service) ORDER BY x.port ON CONFLICT DO NOTHING;
 SELECT port INTO existing_web FROM workspace_port_reservation WHERE workspace_port_reservation.allocation_id=existing.id AND service='web';
 SELECT port INTO existing_api FROM workspace_port_reservation WHERE workspace_port_reservation.allocation_id=existing.id AND service='api';
 IF existing_web IS DISTINCT FROM requested_web_port OR existing_api IS DISTINCT FROM requested_api_port THEN RAISE EXCEPTION 'Port allocation conflict' USING ERRCODE='unique_violation'; END IF;
 RETURN existing.id;
END; $$;
REVOKE EXECUTE ON FUNCTION record_workspace_allocation(uuid,uuid,text,integer,integer) FROM PUBLIC;
