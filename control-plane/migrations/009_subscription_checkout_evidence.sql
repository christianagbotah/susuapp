-- Additive source migration for the dedicated subscription control plane.
-- Fixture evidence is deliberately not payment or activation authority.
CREATE TABLE subscription_checkout_attempt (
 id uuid PRIMARY KEY,
 quote_id uuid NOT NULL UNIQUE REFERENCES subscription_month_quote(id),
 reference text NOT NULL UNIQUE CHECK(reference ~ '^ISU-SUB-[A-F0-9]{24}$'),
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','checkout_ready','review_required','verified_fixture')),
 created_at timestamptz NOT NULL DEFAULT now(),
 transaction_id text UNIQUE CHECK(transaction_id IS NULL OR transaction_id ~ '^fixture-[A-Za-z0-9-]{1,100}$'),
 gross_p integer, fee_p integer, net_p integer,
 CHECK ((state='verified_fixture')=(transaction_id IS NOT NULL)),
 CHECK ((state='verified_fixture')=(gross_p IS NOT NULL)),
 CHECK (gross_p IS NULL OR gross_p>0),
 CHECK ((fee_p IS NULL)=(net_p IS NULL)),
 CHECK (fee_p IS NULL OR (gross_p IS NOT NULL AND fee_p>=0 AND net_p>=0 AND gross_p::bigint=fee_p::bigint+net_p::bigint))
);
CREATE FUNCTION claim_subscription_checkout(i uuid,q uuid,r text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE a subscription_checkout_attempt%ROWTYPE; price integer;
BEGIN
 SELECT monthly_p INTO STRICT price FROM subscription_month_quote WHERE id=q FOR UPDATE;
 IF price<=0 THEN RAISE EXCEPTION 'Positive quote required' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO a FROM subscription_checkout_attempt WHERE quote_id=q;
 IF FOUND THEN
  IF a.id IS DISTINCT FROM i OR a.reference IS DISTINCT FROM r THEN RAISE EXCEPTION 'Attempt identity conflict' USING ERRCODE='check_violation'; END IF;
  RETURN a.state;
 END IF;
 INSERT INTO subscription_checkout_attempt(id,quote_id,reference) VALUES(i,q,r);
 RETURN 'new_claim';
END $$;
CREATE FUNCTION mark_subscription_checkout(i uuid,s text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 IF s IS NULL OR s NOT IN ('checkout_ready','review_required') THEN RAISE EXCEPTION 'Invalid checkout outcome' USING ERRCODE='check_violation'; END IF;
 UPDATE subscription_checkout_attempt SET state=s WHERE id=i AND (state='claimed' OR (state='checkout_ready' AND s='review_required'));
 IF NOT FOUND THEN RAISE EXCEPTION 'Checkout already resolved or absent' USING ERRCODE='check_violation'; END IF;
 RETURN s;
END $$;
CREATE FUNCTION verify_subscription_fixture(i uuid,r text,txn text,paid_p integer,gross integer,fee integer,net integer) RETURNS text LANGUAGE plpgsql AS $$
DECLARE a subscription_checkout_attempt%ROWTYPE; price integer;
BEGIN
 SELECT * INTO STRICT a FROM subscription_checkout_attempt WHERE id=i FOR UPDATE;
 SELECT monthly_p INTO STRICT price FROM subscription_month_quote WHERE id=a.quote_id;
 IF r IS DISTINCT FROM a.reference OR txn IS NULL OR txn !~ '^fixture-[A-Za-z0-9-]{1,100}$' OR paid_p IS DISTINCT FROM price OR gross IS NULL OR gross<price OR (fee IS NULL)<>(net IS NULL) OR (fee IS NOT NULL AND (fee<0 OR net<0 OR gross::bigint<>fee::bigint+net::bigint)) OR (gross<>price AND (fee IS NULL OR fee<=0 OR net<>price)) THEN
  RAISE EXCEPTION 'Verification identity or amount mismatch' USING ERRCODE='check_violation';
 END IF;
 IF a.state='verified_fixture' THEN
  IF a.transaction_id IS DISTINCT FROM txn OR a.gross_p IS DISTINCT FROM gross OR a.fee_p IS DISTINCT FROM fee OR a.net_p IS DISTINCT FROM net THEN RAISE EXCEPTION 'Conflicting verification replay' USING ERRCODE='check_violation'; END IF;
  RETURN a.state;
 END IF;
 UPDATE subscription_checkout_attempt SET state='verified_fixture',transaction_id=txn,gross_p=gross,fee_p=fee,net_p=net WHERE id=i;
 RETURN 'verified_fixture';
END $$;
CREATE TABLE subscription_alert_claim (
 attempt_id uuid NOT NULL REFERENCES subscription_checkout_attempt(id),
 channel text NOT NULL CHECK(channel IN ('sms','email')),
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','accepted_fixture','review_required')),
 PRIMARY KEY(attempt_id,channel)
);
CREATE FUNCTION claim_subscription_alert(i uuid,c text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE a subscription_checkout_attempt%ROWTYPE; previous text;
BEGIN
 SELECT * INTO STRICT a FROM subscription_checkout_attempt WHERE id=i FOR UPDATE;
 IF a.state<>'verified_fixture' THEN RAISE EXCEPTION 'Payment evidence required' USING ERRCODE='check_violation'; END IF;
 SELECT state INTO previous FROM subscription_alert_claim WHERE attempt_id=i AND channel=c;
 IF FOUND THEN RETURN previous; END IF;
 INSERT INTO subscription_alert_claim(attempt_id,channel) VALUES(i,c);
 RETURN 'new_claim';
END $$;
CREATE FUNCTION finish_subscription_alert(i uuid,c text,s text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
 IF s IS NULL OR s NOT IN ('accepted_fixture','review_required') THEN RAISE EXCEPTION 'Invalid alert outcome' USING ERRCODE='check_violation'; END IF;
 UPDATE subscription_alert_claim SET state=s WHERE attempt_id=i AND channel=c AND state='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Alert already resolved or absent' USING ERRCODE='check_violation'; END IF;
 RETURN s;
END $$;
REVOKE ALL ON subscription_checkout_attempt,subscription_alert_claim FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION claim_subscription_checkout(uuid,uuid,text),mark_subscription_checkout(uuid,text),verify_subscription_fixture(uuid,text,text,integer,integer,integer,integer),claim_subscription_alert(uuid,text),finish_subscription_alert(uuid,text,text) FROM PUBLIC;
