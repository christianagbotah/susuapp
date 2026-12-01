-- Restricted, invitation-based first customer onboarding. No public grants.
-- An operator must independently verify the recipient before issuing access.
CREATE TABLE subscriber_account (
 id uuid PRIMARY KEY,
 proposal_id uuid NOT NULL UNIQUE REFERENCES subscription_proposal(id),
 contact_review_sha256 text NOT NULL CHECK(contact_review_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 CHECK(revoked_at IS NULL OR revoked_at>=created_at)
);
CREATE TABLE subscriber_invitation (
 token_digest text PRIMARY KEY CHECK(token_digest ~ '^[a-f0-9]{64}$'),
 account_id uuid NOT NULL REFERENCES subscriber_account(id),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 CHECK(consumed_at IS NULL OR (consumed_at>=issued_at AND consumed_at<expires_at))
);
CREATE TABLE subscriber_session (
 token_digest text PRIMARY KEY CHECK(token_digest ~ '^[a-f0-9]{64}$'),
 account_id uuid NOT NULL REFERENCES subscriber_account(id),
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '8 hours'),
 CHECK(revoked_at IS NULL OR revoked_at>=created_at)
);
CREATE INDEX subscriber_invitation_account ON subscriber_invitation(account_id,issued_at DESC);
CREATE INDEX subscriber_session_account ON subscriber_session(account_id,expires_at);
CREATE FUNCTION record_subscriber_account(i uuid,p uuid,e text) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE existing public.subscriber_account%ROWTYPE;
BEGIN
 PERFORM 1 FROM public.subscription_proposal WHERE id=p FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Proposal unavailable' USING ERRCODE='check_violation'; END IF;
 INSERT INTO public.subscriber_account(id,proposal_id,contact_review_sha256) VALUES(i,p,e) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT existing FROM public.subscriber_account WHERE proposal_id=p;
 IF existing.id IS DISTINCT FROM i OR existing.contact_review_sha256 IS DISTINCT FROM e OR existing.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Account identity conflict' USING ERRCODE='check_violation'; END IF;
 RETURN i;
END $$;
CREATE FUNCTION issue_subscriber_invitation(i uuid,d text) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE a public.subscriber_account%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT a FROM public.subscriber_account WHERE id=i FOR UPDATE;
 IF a.revoked_at IS NOT NULL THEN RETURN false; END IF;
 t:=clock_timestamp();
 IF (SELECT count(*) FROM public.subscriber_invitation WHERE account_id=i AND issued_at>t-interval '1 hour')>=5 THEN RETURN false; END IF;
 INSERT INTO public.subscriber_invitation(token_digest,account_id,issued_at,expires_at) VALUES(d,i,t,t+interval '15 minutes');
 RETURN true;
END $$;
CREATE FUNCTION redeem_subscriber_invitation(d text,s text) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE i public.subscriber_invitation%ROWTYPE; a public.subscriber_account%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO i FROM public.subscriber_invitation WHERE token_digest=d;
 IF NOT FOUND OR d=s THEN RETURN false; END IF;
 SELECT * INTO STRICT a FROM public.subscriber_account WHERE id=i.account_id FOR UPDATE;
 IF a.revoked_at IS NOT NULL THEN RETURN false; END IF;
 t:=clock_timestamp();
 UPDATE public.subscriber_invitation SET consumed_at=t WHERE token_digest=d AND consumed_at IS NULL AND expires_at>t;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.subscriber_session(token_digest,account_id,created_at,expires_at) VALUES(s,i.account_id,t,t+interval '8 hours');
 RETURN true;
END $$;
CREATE FUNCTION read_subscriber_portal(s text) RETURNS jsonb LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('accountId',a.id,'institution',w.slug,'plan',p.plan_id,'subscriptionStatus',p.status,'activation','disabled',
 'quotes',COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q."periodStart" DESC) FROM (
 SELECT m.id AS "quoteId",m.period_start AS "periodStart",m.period_end AS "periodEnd",m.monthly_p AS "amountP",m.currency,
 CASE WHEN c.state='verified_payment' THEN 'verified_payment' WHEN c.state IS NOT NULL THEN c.state WHEN b.id IS NOT NULL AND b.expires_at>clock_timestamp() THEN 'approved' ELSE 'proposed' END AS "paymentState"
 FROM public.subscription_month_quote m LEFT JOIN public.subscription_collection_approval b ON b.quote_id=m.id LEFT JOIN public.subscription_collection_claim c ON c.approval_id=b.id
 WHERE m.subscription_proposal_id=p.id ORDER BY m.period_start DESC LIMIT 24
 ) q),'[]'::jsonb))
 FROM public.subscriber_session x JOIN public.subscriber_account a ON a.id=x.account_id JOIN public.subscription_proposal p ON p.id=a.proposal_id JOIN public.workspace_request w ON w.id=p.workspace_request_id
 WHERE x.token_digest=s AND x.revoked_at IS NULL AND x.expires_at>clock_timestamp() AND a.revoked_at IS NULL
$$;
CREATE FUNCTION revoke_subscriber_session(s text) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 UPDATE public.subscriber_session SET revoked_at=clock_timestamp() WHERE token_digest=s AND revoked_at IS NULL;
 RETURN FOUND;
END $$;
CREATE FUNCTION revoke_subscriber_account(i uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 UPDATE public.subscriber_account SET revoked_at=clock_timestamp() WHERE id=i AND revoked_at IS NULL;
 RETURN FOUND;
END $$;
REVOKE ALL ON subscriber_account,subscriber_invitation,subscriber_session FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION record_subscriber_account(uuid,uuid,text),issue_subscriber_invitation(uuid,text),redeem_subscriber_invitation(text,text),read_subscriber_portal(text),revoke_subscriber_session(text),revoke_subscriber_account(uuid) FROM PUBLIC;
COMMENT ON TABLE subscriber_account IS 'Controlled first-subscriber access only. External verified contact review required; no public signup, collection approval or workspace activation authority.';
