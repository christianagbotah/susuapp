# External loan payout accounting candidate

This is a read-only synthetic candidate, not permission to activate a loan or post a journal.

For an approved loan with principal P, contractual origination fee F and net payout N = P - F, a separately confirmed provider debit of N + provider fee S has the following provisional treatment when the institution bears S:

| Account/classification | Debit | Credit |
|---|---:|---:|
| 1040 Loan Portfolio | P | |
| Unmapped provider fee expense | S | |
| 1020 Mobile money settlement float | | N + S |
| 4020 Loan Interest & Fee Income | | F |

No member wallet balance changes. Future interest is not recognized at origination. The existing combined loan interest/fee classification is retained as a candidate only; applicable accounting policy, fee recognition, fee-bearing party, account mapping and actual funding availability must be independently approved. A missing provider fee account must not be silently mapped to an unrelated expense.

The projector compares an immutable quote digest, original claim and independent review, all supplied terminal observations, and independent statement identity and debit arithmetic. It fails closed on conflicting network references or fees, missing explicit status currency, duplicate evidence, and changed contractual terms. The caller must still prove evidence completeness, authentic statement provenance, approved fee limit, merchant account and destination ownership. It is not a provider statement parser or a funding check. No database write, journal posting, API exposure or live settlement is introduced.

## Disposable zero-fee atomic settlement rehearsal

A restricted CI-only service exercises exact zero-fee external payout activation and a balanced two-line journal in one serializable transaction. The database additionally requires the disposable `isusu_ci` role and database, original accepted claim, consistent explicit GHS evidence, exact journal, and matching application/approval activation at commit. One receipt per claim, statement and network reference is retained. A replay must match the original evidence; no member wallet mutation occurs. This is synthetic fixture evidence only, not an authenticated merchant settlement, funding certification or production authority. Fee-bearing loans, live activation, downstream portfolio evidence integration, and real statement ingestion remain excluded.

### Post-settlement evidence boundary

The synthetic fixture seals its original observation set once settlement commits and denies unsupported repayment, financial lifecycle mutation and generic journal reversal. A late response cannot overwrite or invalidate a previously matched settlement digest; later evidence investigation and real external loan lifecycle support require separate acceptance. The ordinary internal-wallet workflow is unchanged. These restrictions do not authorize any commercial payout.
