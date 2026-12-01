CREATE TABLE "InternalTransferReceipt" (
 "id" TEXT NOT NULL,
 "senderId" TEXT NOT NULL,
 "recipientId" TEXT NOT NULL,
 "recipientName" TEXT NOT NULL,
 "recipientPhone" TEXT NOT NULL,
 "requestId" TEXT NOT NULL,
 "amountP" INTEGER NOT NULL,
 "note" TEXT NOT NULL,
 "senderBeforeP" INTEGER NOT NULL,
 "senderAfterP" INTEGER NOT NULL,
 "recipientBeforeP" INTEGER NOT NULL,
 "recipientAfterP" INTEGER NOT NULL,
 "reference" TEXT NOT NULL,
 "journalEntryNo" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "InternalTransferReceipt_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "InternalTransferReceipt_movement_check" CHECK ("senderId"<>"recipientId" AND "amountP">0 AND "senderBeforeP">=0 AND "senderAfterP">=0 AND "recipientBeforeP">=0 AND "recipientAfterP">=0 AND "senderBeforeP"::bigint-"senderAfterP"="amountP" AND "recipientAfterP"::bigint-"recipientBeforeP"="amountP")
);
CREATE UNIQUE INDEX "InternalTransferReceipt_senderId_requestId_key" ON "InternalTransferReceipt"("senderId","requestId");
CREATE UNIQUE INDEX "InternalTransferReceipt_reference_key" ON "InternalTransferReceipt"("reference");
CREATE UNIQUE INDEX "InternalTransferReceipt_journalEntryNo_key" ON "InternalTransferReceipt"("journalEntryNo");
CREATE INDEX "InternalTransferReceipt_senderId_createdAt_idx" ON "InternalTransferReceipt"("senderId","createdAt");
CREATE INDEX "InternalTransferReceipt_recipientId_createdAt_idx" ON "InternalTransferReceipt"("recipientId","createdAt");
CREATE FUNCTION retain_internal_transfer_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Transfer receipt is immutable' USING ERRCODE='check_violation'; END $$;
CREATE TRIGGER retain_internal_transfer_receipt BEFORE UPDATE OR DELETE ON "InternalTransferReceipt" FOR EACH ROW EXECUTE FUNCTION retain_internal_transfer_receipt();
