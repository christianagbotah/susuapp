-- Commercial checkout authorization is distinct from immutable proposed prices,
-- synthetic rehearsal, institutional accounts and actual workspace activation.
CREATE TABLE subscription_collection_approval (
 id uuid PRIMARY KEY,
 quote_id uuid NOT NULL UNIQUE REFERENCES subscription_month_quote(id),
 approved_amount_p integer NOT NULL CHECK(approved_amount_p>0),
 approval_evidence_sha256 text NOT NULL CHECK(approval_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 approved_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 CHECK(expires_at>approved_at AND expires_at<=approved_at+interval '24 hours'),
 status text NOT NULL DEFAULT 'approved' CHECK(status='approved')
);
CREATE TRIGGER immutable_collection_approval BEFORE UPDATE OR DELETE ON subscription_collection_approval FOR EACH ROW EXECUTE FUNCTION reject_package_revision_mutation();
CREATE TABLE subscription_collection_claim (
 id uuid PRIMARY KEY,
 approval_id uuid NOT NULL UNIQUE REFERENCES subscription_collection_approval(id),
 reference text NOT NULL UNIQUE CHECK(reference ~ '^ISU-BIL-[A-F0-9]{24}$'),
 amount_p integer NOT NULL CHECK(amount_p>0),
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','checkout_ready','review_required','verified_payment')),
 checkout_id text UNIQUE CHECK(checkout_id IS NULL OR checkout_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 transaction_id text UNIQUE CHECK(transaction_id IS NULL OR (transaction_id ~ '^[A-Za-z0-9_-]{1,128}$' AND transaction_id NOT LIKE 'fixture-%')),
 gross_p integer, fee_p integer, net_p integer,
 payment_method text CHECK(payment_method IS NULL OR payment_method ~ '^[A-Za-z0-9 _-]{1,40}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 verified_at timestamptz,
 CHECK(state<>'checkout_ready' OR checkout_id IS NOT NULL),
 CHECK((state='verified_payment')=(transaction_id IS NOT NULL)),
 CHECK((state='verified_payment')=(gross_p IS NOT NULL)),
 CHECK((state='verified_payment')=(fee_p IS NOT NULL)),
 CHECK((state='verified_payment')=(net_p IS NOT NULL)),
 CHECK((state='verified_payment')=(payment_method IS NOT NULL)),
 CHECK((state='verified_payment')=(verified_at IS NOT NULL)),
 CHECK(gross_p IS NULL OR (gross_p>0 AND fee_p>=0 AND net_p>=0 AND gross_p::bigint=fee_p::bigint+net_p::bigint AND (gross_p=amount_p OR (net_p=amount_p AND fee_p>0))))
);
CREATE FUNCTION record_collection_approval(i uuid,q uuid,amount integer,evidence text,expiry timestamptz) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE price integer;
BEGIN
 SELECT monthly_p INTO STRICT price FROM subscription_month_quote WHERE id=q FOR UPDATE;
 IF price<=0 OR amount IS DISTINCT FROM price THEN RAISE EXCEPTION 'Exact positive quote required' USING ERRCODE='check_violation'; END IF;
 INSERT INTO subscription_collection_approval(id,quote_id,approved_amount_p,approval_evidence_sha256,expires_at) VALUES(i,q,amount,evidence,expiry);
 RETURN i;
END $$;
CREATE FUNCTION claim_approved_collection(i uuid,a uuid,r text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE approval subscription_collection_approval%ROWTYPE; previous subscription_collection_claim%ROWTYPE;
BEGIN
 SELECT * INTO STRICT approval FROM subscription_collection_approval WHERE id=a FOR UPDATE;
 SELECT * INTO previous FROM subscription_collection_claim WHERE approval_id=a;
 IF FOUND THEN
 IF previous.id IS DISTINCT FROM i OR previous.reference IS DISTINCT FROM r THEN RAISE EXCEPTION 'Conflicting collection identity' USING ERRCODE='check_violation'; END IF;
 RETURN previous.state;
 END IF;
 IF approval.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Collection approval expired' USING ERRCODE='check_violation'; END IF;
 INSERT INTO subscription_collection_claim(id,approval_id,reference,amount_p) VALUES(i,a,r,approval.approved_amount_p);
 RETURN 'new_claim';
END $$;
CREATE FUNCTION record_collection_checkout(i uuid,session text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 IF session IS NULL THEN RAISE EXCEPTION 'Checkout identity required' USING ERRCODE='check_violation'; END IF;
 UPDATE subscription_collection_claim SET state='checkout_ready',checkout_id=session WHERE id=i AND state='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout already resolved or absent' USING ERRCODE='check_violation'; END IF;
 RETURN 'checkout_ready';
END $$;
CREATE FUNCTION record_collection_review(i uuid) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 UPDATE subscription_collection_claim SET state='review_required' WHERE id=i AND state IN ('claimed','checkout_ready');
 IF NOT FOUND THEN RAISE EXCEPTION 'Collection already resolved or absent' USING ERRCODE='check_violation'; END IF;
 RETURN 'review_required';
END $$;
-- Restricted reconciliation worker only; provider evidence must be independently checked
-- before calling. Database constraints are not evidence of provider authenticity.
CREATE FUNCTION record_collection_payment(i uuid,r text,txn text,amount integer,gross integer,fee integer,net integer,method text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE c subscription_collection_claim%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM subscription_collection_claim WHERE id=i FOR UPDATE;
 IF r IS DISTINCT FROM c.reference OR amount IS DISTINCT FROM c.amount_p OR txn IS NULL OR gross IS NULL OR fee IS NULL OR net IS NULL OR method IS NULL THEN RAISE EXCEPTION 'Unmatched collection evidence' USING ERRCODE='check_violation'; END IF;
 IF c.state='verified_payment' THEN
 IF c.transaction_id IS DISTINCT FROM txn OR c.gross_p IS DISTINCT FROM gross OR c.fee_p IS DISTINCT FROM fee OR c.net_p IS DISTINCT FROM net OR c.payment_method IS DISTINCT FROM method THEN RAISE EXCEPTION 'Conflicting payment replay' USING ERRCODE='check_violation'; END IF;
 RETURN c.state;
 END IF;
 UPDATE subscription_collection_claim SET state='verified_payment',transaction_id=txn,gross_p=gross,fee_p=fee,net_p=net,payment_method=method,verified_at=clock_timestamp() WHERE id=i;
 RETURN 'verified_payment';
END $$;
REVOKE ALL ON subscription_collection_approval,subscription_collection_claim FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION record_collection_approval(uuid,uuid,integer,text,timestamptz),claim_approved_collection(uuid,uuid,text),record_collection_checkout(uuid,text),record_collection_review(uuid),record_collection_payment(uuid,text,text,integer,integer,integer,integer,text) FROM PUBLIC;
COMMENT ON TABLE subscription_collection_claim IS 'Restricted commercial collection evidence foundation; no runtime grants, public API or entitlement activation. Never import pilot or synthetic evidence as a subscription payment.';
