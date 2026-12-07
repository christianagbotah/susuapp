-- Personal informational preferences, not delivery or security controls.
CREATE TABLE "AdminNotificationPreference" (
 "userId" TEXT PRIMARY KEY REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 2147483647),
 "loanAlerts" TEXT NOT NULL CHECK ("loanAlerts" IN ('on','off')),
 "agentAlerts" TEXT NOT NULL CHECK ("agentAlerts" IN ('on','off')),
 "systemUpdates" TEXT NOT NULL CHECK ("systemUpdates" IN ('on','off')),
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE FUNCTION protect_admin_preferences() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.revision<>1 OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."userId" AND role='admin') THEN RAISE EXCEPTION 'Administrator preference required' USING ERRCODE='check_violation'; END IF;
 ELSE
  IF NEW."userId" IS DISTINCT FROM OLD."userId" OR NEW.revision<>OLD.revision+1 OR NEW."updatedAt"<OLD."updatedAt" OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."userId" AND role='admin') THEN RAISE EXCEPTION 'Invalid preference revision' USING ERRCODE='check_violation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER admin_preference_revision BEFORE INSERT OR UPDATE ON "AdminNotificationPreference" FOR EACH ROW EXECUTE FUNCTION protect_admin_preferences();
