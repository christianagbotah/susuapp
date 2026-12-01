-- Calendar-month renewal policy. No actual workspace activation or suspension grants.
CREATE FUNCTION subscription_renewal_snapshot(p uuid, as_of date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
WITH RECURSIVE paid AS (
 SELECT q.period_start,q.period_end FROM public.subscription_month_quote q
 JOIN public.subscription_collection_approval a ON a.quote_id=q.id
 JOIN public.subscription_collection_claim c ON c.approval_id=a.id
 WHERE q.subscription_proposal_id=p AND q.monthly_p>0 AND c.state='verified_payment'
 AND c.amount_p=q.monthly_p AND c.verified_at < ((as_of+1)::timestamp AT TIME ZONE 'UTC')
), chain AS (
 SELECT period_end FROM paid WHERE period_start<=as_of AND period_end>as_of
 UNION ALL SELECT n.period_end FROM chain b JOIN paid n ON n.period_start=b.period_end
), expiry AS (
 SELECT COALESCE((SELECT max(period_end) FROM chain),(SELECT max(period_end) FROM paid WHERE period_end<=as_of)) AS e
), policy AS (
 SELECT s.plan_id,e,as_of-e AS delta FROM public.subscription_proposal s CROSS JOIN expiry WHERE s.id=p
)
SELECT jsonb_build_object('state',CASE WHEN plan_id='free' THEN 'free_plan' WHEN e IS NULL THEN 'pending' WHEN delta<0 THEN 'active' WHEN delta<7 THEN 'grace' ELSE 'suspended' END,
'expiresOn',CASE WHEN plan_id='free' THEN NULL ELSE e END,'graceEndsOn',CASE WHEN plan_id='free' THEN NULL ELSE e+7 END,
'reminder',CASE WHEN plan_id='free' OR e IS NULL THEN NULL WHEN delta>=7 THEN 'suspended' WHEN delta>=6 THEN 'grace_6' WHEN delta>=3 THEN 'grace_3' WHEN delta>=0 THEN 'expired' WHEN delta>=-1 THEN 'before_1' WHEN delta>=-3 THEN 'before_3' WHEN delta>=-7 THEN 'before_7' WHEN delta>=-14 THEN 'before_14' ELSE NULL END,
'activation','not_granted')
FROM policy WHERE as_of BETWEEN DATE '2026-11-01' AND DATE '2101-02-01'
$$;
CREATE TABLE subscription_renewal_notice (
 proposal_id uuid NOT NULL REFERENCES subscription_proposal(id),
 expires_on date NOT NULL,
 stage text NOT NULL CHECK(stage IN ('before_14','before_7','before_3','before_1','expired','grace_3','grace_6','suspended')),
 channel text NOT NULL CHECK(channel IN ('sms','email')),
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','provider_accepted','review_required','superseded')),
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 resolved_at timestamptz,
 PRIMARY KEY(proposal_id,expires_on,stage,channel),
 CHECK((state='claimed')=(resolved_at IS NULL))
);
-- The trusted worker must verify contact/consent separately. No contact data or transport here.
CREATE FUNCTION claim_subscription_renewal_notice(p uuid,e date,s text,c text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE snapshot jsonb; previous text;
BEGIN
 IF s IS NULL OR c IS NULL OR c NOT IN ('sms','email') OR e IS NULL THEN RAISE EXCEPTION 'Invalid renewal notice' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM public.subscription_proposal WHERE id=p FOR UPDATE;
 IF NOT FOUND THEN RETURN 'not_due'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.subscriber_account WHERE proposal_id=p AND revoked_at IS NULL) THEN RETURN 'not_due'; END IF;
 snapshot:=public.subscription_renewal_snapshot(p,(clock_timestamp() AT TIME ZONE 'UTC')::date);
 IF snapshot->>'expiresOn' IS DISTINCT FROM e::text OR snapshot->>'reminder' IS DISTINCT FROM s THEN RETURN 'not_due'; END IF;
 INSERT INTO public.subscription_renewal_notice(proposal_id,expires_on,stage,channel) VALUES(p,e,s,c) ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'new_claim'; END IF;
 SELECT state INTO STRICT previous FROM public.subscription_renewal_notice WHERE proposal_id=p AND expires_on=e AND stage=s AND channel=c;
 RETURN previous;
END $$;
CREATE FUNCTION finish_subscription_renewal_notice(p uuid,e date,s text,c text,outcome text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF outcome IS NULL OR outcome NOT IN ('provider_accepted','review_required','superseded') THEN RAISE EXCEPTION 'Invalid notice outcome' USING ERRCODE='check_violation'; END IF;
 UPDATE public.subscription_renewal_notice SET state=outcome,resolved_at=clock_timestamp() WHERE proposal_id=p AND expires_on=e AND stage=s AND channel=c AND state='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Notice claim unavailable' USING ERRCODE='check_violation'; END IF;
 RETURN outcome;
END $$;
REVOKE ALL ON subscription_renewal_notice FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION subscription_renewal_snapshot(uuid,date),claim_subscription_renewal_notice(uuid,date,text,text),finish_subscription_renewal_notice(uuid,date,text,text,text) FROM PUBLIC;
COMMENT ON TABLE subscription_renewal_notice IS 'At-most-once reminder evidence. No automatic retry of uncertain transport outcomes. No live scheduler or entitlement mutation.';

-- Session-scoped snapshot extension. No subscriber can choose another proposal.
CREATE FUNCTION read_subscriber_portal_with_renewal(s text) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
WITH snapshot AS MATERIALIZED (SELECT public.read_subscriber_portal(s) AS value)
SELECT value || jsonb_build_object('renewal',public.subscription_renewal_snapshot(a.proposal_id,(clock_timestamp() AT TIME ZONE 'UTC')::date))
FROM snapshot JOIN public.subscriber_account a ON a.id=(value->>'accountId')::uuid WHERE value IS NOT NULL AND a.revoked_at IS NULL
$$;
REVOKE EXECUTE ON FUNCTION read_subscriber_portal_with_renewal(text) FROM PUBLIC;
