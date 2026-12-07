-- Payment success and immutable settlement must coexist at transaction commit.
-- Existing contradictions require reconciliation rather than silent repair.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "PaymentIntent" i LEFT JOIN "PaymentSettlement" s ON s."paymentIntentId"=i.id WHERE (i.status='success') IS DISTINCT FROM (s.id IS NOT NULL)) THEN
   RAISE EXCEPTION 'Existing payment settlement state requires reconciliation' USING ERRCODE='check_violation';
 END IF;
 IF EXISTS (SELECT 1 FROM "PaymentProviderEvent" e JOIN "PaymentIntent" i ON i.id=e."paymentIntentId" WHERE e."statusCheckStatus"='verified' AND (e."providerAmountP" IS DISTINCT FROM i."totalP" OR e."providerCurrency" IS DISTINCT FROM i.currency)) THEN
   RAISE EXCEPTION 'Existing verified provider economics require reconciliation' USING ERRCODE='check_violation';
 END IF;
END $$;
CREATE FUNCTION enforce_payment_verified_economics() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i "PaymentIntent"%ROWTYPE;
BEGIN
 IF NEW."statusCheckStatus"='verified' THEN
   SELECT * INTO i FROM "PaymentIntent" WHERE id=NEW."paymentIntentId" FOR SHARE;
   IF NOT FOUND OR NEW."providerAmountP" IS DISTINCT FROM i."totalP" OR NEW."providerCurrency" IS DISTINCT FROM i.currency THEN
     RAISE EXCEPTION 'Verified provider economics do not match intent' USING ERRCODE='check_violation';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER enforce_payment_verified_economics_update BEFORE UPDATE ON "PaymentProviderEvent" FOR EACH ROW EXECUTE FUNCTION enforce_payment_verified_economics();

CREATE FUNCTION enforce_payment_commit_pair() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE intent_id text; current_status text; settlement_exists boolean;
BEGIN
 IF TG_TABLE_NAME='PaymentSettlement' THEN intent_id:=NEW."paymentIntentId"; ELSE intent_id:=NEW.id; END IF;
 -- Query the final row state, not a stale intermediate NEW image.
 SELECT i.status INTO current_status FROM "PaymentIntent" i WHERE i.id=intent_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment intent missing at commit' USING ERRCODE='check_violation'; END IF;
 SELECT EXISTS(SELECT 1 FROM "PaymentSettlement" s WHERE s."paymentIntentId"=intent_id) INTO settlement_exists;
 IF (current_status='success') IS DISTINCT FROM settlement_exists THEN
   RAISE EXCEPTION 'Payment success and settlement must commit together' USING ERRCODE='check_violation';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_intent_commit_pair AFTER INSERT OR UPDATE ON "PaymentIntent"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_payment_commit_pair();
CREATE CONSTRAINT TRIGGER payment_settlement_commit_pair AFTER INSERT ON "PaymentSettlement"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_payment_commit_pair();
