-- Preserve accrual evidence and require the corresponding source journal.
-- Does not authorize any production posting or payment.
CREATE FUNCTION check_payroll_accrual_journal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j "JournalEntry"%ROWTYPE; debit_total bigint; credit_total bigint; line_count bigint; invalid_count bigint;
BEGIN
 IF TG_OP='TRUNCATE' THEN
  RAISE EXCEPTION 'Payroll accrual history retained' USING ERRCODE='check_violation';
 END IF;
 IF NEW.status<>'posted' THEN RETURN NEW; END IF;
 SELECT * INTO j FROM "JournalEntry" WHERE "entryNo"=NEW."journalEntryNo";
 IF NOT FOUND OR j.source IS DISTINCT FROM ('payroll_accrual:'||NEW."runId")
  OR j."postedByUserId" IS DISTINCT FROM NEW."reviewedBy"
  OR j.date IS DISTINCT FROM (date_trunc('month',to_date(NEW.period||'-01','YYYY-MM-DD')::timestamp)+interval '1 month'-interval '1 millisecond')
  OR EXISTS(SELECT 1 FROM "JournalEntry" WHERE source='reversal:'||NEW."journalEntryNo")
 THEN RAISE EXCEPTION 'Payroll journal identity mismatch' USING ERRCODE='check_violation'; END IF;
 SELECT coalesce(sum("debitP"),0),coalesce(sum("creditP"),0),count(*),
 count(*) FILTER(WHERE "debitP"<0 OR "creditP"<0 OR ("debitP">0)=("creditP">0)
 OR ("debitP">0 AND account NOT IN ('5020 Staff Salaries','5030 Employer pension expense','5040 Employer voluntary pension expense'))
 OR ("creditP">0 AND account NOT IN ('2040 Net salaries payable','2050 PAYE payable','2060 Tier 1 / SSNIT payable','2070 Tier 2 pension payable','2080 Tier 3 pension payable')))
 INTO debit_total,credit_total,line_count,invalid_count FROM "JournalLine" WHERE "entryId"=j.id;
 IF debit_total<>NEW."totalP" OR credit_total<>NEW."totalP" OR line_count<2 OR line_count>100 OR invalid_count<>0
 THEN RAISE EXCEPTION 'Payroll journal amount or classification mismatch' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_payroll_accrual_journal BEFORE UPDATE ON "PayrollAccrualPosting"
FOR EACH ROW EXECUTE FUNCTION check_payroll_accrual_journal();
CREATE TRIGGER retain_payroll_accrual_table BEFORE TRUNCATE ON "PayrollAccrualPosting"
FOR EACH STATEMENT EXECUTE FUNCTION check_payroll_accrual_journal();
