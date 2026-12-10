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
