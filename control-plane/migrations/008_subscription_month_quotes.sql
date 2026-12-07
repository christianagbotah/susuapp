-- Software subscription price proposals only, separate from institutional money and ledgers.
ALTER TABLE package_revision ADD CONSTRAINT package_revision_price_identity UNIQUE(catalog_version,plan_id,monthly_p);
ALTER TABLE subscription_proposal ADD CONSTRAINT subscription_proposal_price_identity UNIQUE(id,catalog_version,plan_id);
CREATE TABLE subscription_month_quote (
 id uuid PRIMARY KEY,
 subscription_proposal_id uuid NOT NULL,
 catalog_version text NOT NULL,
 plan_id text NOT NULL,
 period_start date NOT NULL CHECK(period_start BETWEEN DATE '2026-11-01' AND DATE '2100-12-01' AND extract(day FROM period_start)=1),
 period_end date GENERATED ALWAYS AS ((period_start + interval '1 month')::date) STORED,
 monthly_p integer NOT NULL CHECK(monthly_p>=0),
 currency text NOT NULL DEFAULT 'GHS' CHECK(currency='GHS'),
 status text NOT NULL DEFAULT 'proposed' CHECK(status='proposed'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(subscription_proposal_id,period_start),
 FOREIGN KEY(subscription_proposal_id,catalog_version,plan_id) REFERENCES subscription_proposal(id,catalog_version,plan_id),
 FOREIGN KEY(catalog_version,plan_id,monthly_p) REFERENCES package_revision(catalog_version,plan_id,monthly_p)
);
CREATE TRIGGER immutable_month_quote BEFORE UPDATE OR DELETE ON subscription_month_quote FOR EACH ROW EXECUTE FUNCTION reject_package_revision_mutation();
CREATE FUNCTION record_subscription_month_quote(new_quote_id uuid, requested_proposal uuid, requested_month date) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE proposed subscription_proposal%ROWTYPE; price integer; previous subscription_month_quote%ROWTYPE;
BEGIN
 SELECT * INTO STRICT proposed FROM subscription_proposal WHERE id=requested_proposal FOR UPDATE;
 SELECT monthly_p INTO STRICT price FROM package_revision WHERE catalog_version=proposed.catalog_version AND plan_id=proposed.plan_id;
 IF price IS NULL THEN RAISE EXCEPTION 'Negotiated enterprise pricing required' USING ERRCODE='check_violation'; END IF;
 INSERT INTO subscription_month_quote(id,subscription_proposal_id,catalog_version,plan_id,period_start,monthly_p) VALUES(new_quote_id,requested_proposal,proposed.catalog_version,proposed.plan_id,requested_month,price) ON CONFLICT DO NOTHING;
 SELECT * INTO previous FROM subscription_month_quote WHERE subscription_proposal_id=requested_proposal AND period_start=requested_month;
 IF NOT FOUND OR previous.id IS DISTINCT FROM new_quote_id OR previous.monthly_p IS DISTINCT FROM price THEN RAISE EXCEPTION 'Subscription quote identity conflict' USING ERRCODE='check_violation'; END IF;
 RETURN previous.id;
END; $$;
REVOKE ALL ON subscription_month_quote FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION record_subscription_month_quote(uuid,uuid,date) FROM PUBLIC;
COMMENT ON TABLE subscription_month_quote IS 'Proposed software subscription month only. No invoice, payment, renewal activation or collection authority.';
