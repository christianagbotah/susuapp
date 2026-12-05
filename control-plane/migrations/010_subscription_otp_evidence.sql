-- Test-only subscription contact verification. Store keyed fingerprints/digests, not plaintext codes.
CREATE TABLE subscription_otp_challenge (
 id uuid PRIMARY KEY,
 quote_id uuid NOT NULL REFERENCES subscription_month_quote(id),
 channel text NOT NULL CHECK(channel IN ('sms','email')),
 destination_digest text NOT NULL CHECK(destination_digest ~ '^[a-f0-9]{64}$'),
 code_digest text NOT NULL CHECK(code_digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 consumed_at timestamptz,
 CHECK(expires_at=created_at+interval '5 minutes'),
 CHECK(consumed_at IS NULL OR (consumed_at>=created_at AND consumed_at<expires_at))
);
CREATE INDEX subscription_otp_destination_time ON subscription_otp_challenge(channel,destination_digest,created_at DESC);
CREATE FUNCTION issue_subscription_otp(i uuid,q uuid,c text,d text,h text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE recent integer; latest timestamptz; t timestamptz;
BEGIN
 IF c IS NULL OR c NOT IN ('sms','email') OR d IS NULL OR d !~ '^[a-f0-9]{64}$' OR h IS NULL OR h !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid OTP binding' USING ERRCODE='check_violation'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(c||':'||d));
 t:=clock_timestamp();
 SELECT count(*),max(created_at) INTO recent,latest FROM subscription_otp_challenge WHERE channel=c AND destination_digest=d AND created_at>t-interval '1 hour';
 IF recent>=5 OR latest>t-interval '1 minute' THEN RAISE EXCEPTION 'OTP rate limit' USING ERRCODE='check_violation'; END IF;
 INSERT INTO subscription_otp_challenge(id,quote_id,channel,destination_digest,code_digest,created_at,expires_at) VALUES(i,q,c,d,h,t,t+interval '5 minutes');
 RETURN i;
END $$;
CREATE FUNCTION consume_subscription_otp(i uuid,q uuid,c text,d text,h text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE t timestamptz:=clock_timestamp();
BEGIN
 UPDATE subscription_otp_challenge SET consumed_at=t WHERE id=i AND quote_id=q AND channel=c AND destination_digest=d AND code_digest=h AND consumed_at IS NULL AND expires_at>t AND attempts<5;
 IF FOUND THEN RETURN true; END IF;
 UPDATE subscription_otp_challenge SET attempts=attempts+1 WHERE id=i AND quote_id=q AND channel=c AND destination_digest=d AND consumed_at IS NULL AND expires_at>t AND attempts<5;
 RETURN false;
END $$;
REVOKE ALL ON subscription_otp_challenge FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION issue_subscription_otp(uuid,uuid,text,text,text),consume_subscription_otp(uuid,uuid,text,text,text) FROM PUBLIC;
