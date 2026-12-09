CREATE TABLE "WalletWithdrawalReview" (
 id TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "walletId" TEXT NOT NULL, "requestId" TEXT NOT NULL,
 channel TEXT NOT NULL CHECK(channel IN ('momo','bank')), "amountP" INTEGER NOT NULL CHECK("amountP">0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','rejected')),
 "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("userId","requestId"),
 CHECK((status='pending' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "reviewNote" IS NULL) OR
 (status IN ('reviewed','rejected') AND "reviewedBy" IS NOT NULL AND "reviewedBy"<>"userId" AND "reviewedAt" IS NOT NULL AND "reviewedAt">="createdAt" AND "reviewNote" IS NOT NULL AND length(btrim("reviewNote")) BETWEEN 5 AND 500))
);
CREATE UNIQUE INDEX wallet_withdrawal_one_pending ON "WalletWithdrawalReview"("userId") WHERE status='pending';
CREATE INDEX "WalletWithdrawalReview_userId_createdAt_idx" ON "WalletWithdrawalReview"("userId","createdAt");
CREATE FUNCTION protect_wallet_withdrawal_review() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE w "Wallet"%ROWTYPE;
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Withdrawal review history retained' USING ERRCODE='check_violation'; END IF;
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'pending' THEN RAISE EXCEPTION 'Pending customer request required' USING ERRCODE='check_violation'; END IF;
 ELSE
 IF OLD.status<>'pending' OR NEW.status NOT IN ('reviewed','rejected') OR (to_jsonb(NEW)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reviewedBy','reviewedAt','reviewNote']) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."reviewedBy" AND role='accountant') THEN RAISE EXCEPTION 'Independent terminal decision required' USING ERRCODE='check_violation'; END IF;
 IF NEW.status='rejected' THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO w FROM "Wallet" WHERE id=NEW."walletId" FOR UPDATE;
 IF NOT FOUND OR w."userId"<>NEW."userId" OR w.type<>'main' OR w.status<>'active' OR w.currency<>'GHS' OR w."balanceP"<NEW."amountP" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."userId" AND role='customer') OR (SELECT count(*) FROM "Wallet" WHERE "userId"=NEW."userId" AND type='main')<>1 THEN RAISE EXCEPTION 'Current owned main wallet evidence required' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER withdrawal_review_guard BEFORE INSERT OR UPDATE OR DELETE ON "WalletWithdrawalReview" FOR EACH ROW EXECUTE FUNCTION protect_wallet_withdrawal_review();
CREATE TRIGGER withdrawal_review_no_truncate BEFORE TRUNCATE ON "WalletWithdrawalReview" FOR EACH STATEMENT EXECUTE FUNCTION protect_wallet_withdrawal_review();
