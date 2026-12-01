CREATE TABLE "LoginAttemptBucket" (
 "key" TEXT NOT NULL PRIMARY KEY,
 "attempts" INTEGER NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "reservation" TEXT NOT NULL,
 CONSTRAINT "LoginAttemptBucket_valid" CHECK ("key" ~ '^[0-9a-f]{64}$' AND "attempts" BETWEEN 1 AND 5 AND "reservation" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
);
CREATE INDEX "LoginAttemptBucket_expiresAt_idx" ON "LoginAttemptBucket"("expiresAt");
