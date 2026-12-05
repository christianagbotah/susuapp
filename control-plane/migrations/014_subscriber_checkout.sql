-- Scoped checkout requests; no public grants or live workers.
CREATE TABLE subscriber_checkout_request (
 approval_id uuid PRIMARY KEY REFERENCES subscription_collection_approval(id),
 account_id uuid NOT NULL REFERENCES subscriber_account(id),
 claim_id uuid NOT NULL UNIQUE,
 reference text NOT NULL UNIQUE CHECK(reference ~ '^ISU-BIL-[A-F0-9]{24}$'),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','processing','processed','review_required')),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION request_subscriber_checkout(s text,q uuid,i uuid,r text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE a public.subscriber_account%ROWTYPE; approval public.subscription_collection_approval%ROWTYPE; previous public.subscriber_checkout_request%ROWTYPE;
BEGIN
 SELECT x.* INTO a FROM public.subscriber_account x JOIN public.subscriber_session t ON t.account_id=x.id WHERE t.token_digest=s AND t.revoked_at IS NULL AND t.expires_at>clock_timestamp() AND x.revoked_at IS NULL FOR UPDATE OF x,t;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 SELECT b.* INTO approval FROM public.subscription_collection_approval b JOIN public.subscription_month_quote m ON m.id=b.quote_id WHERE m.id=q AND m.subscription_proposal_id=a.proposal_id AND m.period_end>(clock_timestamp() AT TIME ZONE 'UTC')::date FOR UPDATE OF b;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 SELECT * INTO previous FROM public.subscriber_checkout_request WHERE approval_id=approval.id;
 IF FOUND THEN RETURN previous.state; END IF;
 IF approval.expires_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM public.subscription_collection_claim WHERE approval_id=approval.id) THEN RETURN 'unavailable'; END IF;
 INSERT INTO public.subscriber_checkout_request(approval_id,account_id,claim_id,reference) VALUES(approval.id,a.id,i,r);
 RETURN 'queued';
END $$;
CREATE FUNCTION take_subscriber_checkout(i uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE x public.subscriber_checkout_request%ROWTYPE;
BEGIN
 UPDATE public.subscriber_checkout_request t SET state='processing' FROM public.subscriber_account a,public.subscription_collection_approval b,public.subscription_month_quote q
 WHERE t.claim_id=i AND t.state='queued' AND t.account_id=a.id AND a.revoked_at IS NULL AND b.id=t.approval_id AND b.expires_at>clock_timestamp() AND q.id=b.quote_id AND q.subscription_proposal_id=a.proposal_id AND q.period_end>(clock_timestamp() AT TIME ZONE 'UTC')::date
 RETURNING t.* INTO x;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('claimId',x.claim_id,'approvalId',x.approval_id,'reference',x.reference);
END $$;
CREATE FUNCTION finish_subscriber_checkout(i uuid,o text) RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF o IS NULL OR o NOT IN ('processed','review_required') THEN RAISE EXCEPTION 'Invalid outcome' USING ERRCODE='check_violation'; END IF;
 IF o='processed' AND NOT EXISTS(SELECT 1 FROM public.subscription_collection_claim c JOIN public.subscriber_checkout_request r ON r.claim_id=c.id AND r.approval_id=c.approval_id AND r.reference=c.reference WHERE c.id=i AND c.state IN ('checkout_ready','verified_payment')) THEN RAISE EXCEPTION 'No checkout evidence' USING ERRCODE='check_violation'; END IF;
 UPDATE public.subscriber_checkout_request SET state=o WHERE claim_id=i AND state='processing';
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout request unavailable' USING ERRCODE='check_violation'; END IF;
 RETURN o;
END $$;
CREATE FUNCTION read_subscriber_checkout_portal(s text) RETURNS jsonb LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
WITH snap AS MATERIALIZED (SELECT public.read_subscriber_portal_with_renewal(s) AS v)
SELECT v || jsonb_build_object('quotes',COALESCE((SELECT jsonb_agg(j.value || jsonb_build_object('requestState',CASE WHEN r.state='queued' AND (b.expires_at<=clock_timestamp() OR (j.value->>'periodEnd')::date<=(clock_timestamp() AT TIME ZONE 'UTC')::date) THEN 'review_required' ELSE r.state END,'canRequest',COALESCE(r.approval_id IS NULL AND c.id IS NULL AND b.expires_at>clock_timestamp() AND (j.value->>'periodEnd')::date>(clock_timestamp() AT TIME ZONE 'UTC')::date,false),'checkoutId',CASE WHEN c.state='checkout_ready' AND a.revoked_at IS NULL AND (j.value->>'periodEnd')::date>(clock_timestamp() AT TIME ZONE 'UTC')::date THEN c.checkout_id ELSE NULL END) ORDER BY j.value->>'periodStart' DESC)
 FROM jsonb_array_elements(v->'quotes') j
 LEFT JOIN public.subscription_collection_approval b ON b.quote_id=(j.value->>'quoteId')::uuid
 LEFT JOIN public.subscriber_checkout_request r ON r.approval_id=b.id AND r.account_id=a.id
 LEFT JOIN public.subscription_collection_claim c ON c.approval_id=b.id),'[]'::jsonb))
FROM snap JOIN public.subscriber_account a ON a.id=(v->>'accountId')::uuid WHERE a.revoked_at IS NULL
$$;
CREATE FUNCTION read_subscriber_receipt(s text,q uuid) RETURNS jsonb LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
SELECT jsonb_build_object('institution',w.slug,'plan',p.plan_id,'quoteId',m.id,'periodStart',m.period_start,'periodEnd',m.period_end,'amountP',m.monthly_p,'grossP',c.gross_p,'feeP',c.fee_p,'netP',c.net_p,'currency',m.currency,'reference',c.reference,'paymentMethod',c.payment_method,'verifiedOn',(c.verified_at AT TIME ZONE 'UTC')::date,'status','verified_payment')
FROM public.subscriber_session t JOIN public.subscriber_account a ON a.id=t.account_id JOIN public.subscription_proposal p ON p.id=a.proposal_id JOIN public.workspace_request w ON w.id=p.workspace_request_id
JOIN public.subscription_month_quote m ON m.subscription_proposal_id=p.id JOIN public.subscription_collection_approval b ON b.quote_id=m.id JOIN public.subscription_collection_claim c ON c.approval_id=b.id
WHERE t.token_digest=s AND t.revoked_at IS NULL AND t.expires_at>clock_timestamp() AND a.revoked_at IS NULL AND m.id=q AND c.state='verified_payment' AND c.amount_p=m.monthly_p
$$;
REVOKE ALL ON subscriber_checkout_request FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION request_subscriber_checkout(text,uuid,uuid,text),take_subscriber_checkout(uuid),finish_subscriber_checkout(uuid,text),read_subscriber_checkout_portal(text),read_subscriber_receipt(text,uuid) FROM PUBLIC;
