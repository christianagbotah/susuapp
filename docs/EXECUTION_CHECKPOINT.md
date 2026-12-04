# iSusuPro Execution Checkpoint

Updated: 2026-12-04 UTC
Repository: christianagbotah/susuapp
Branch: main
Latest known commit: 3d1399d36ca7b5e4afbd03d65d919a161f41381e

## Last verified work
- Payroll accrual user-facing history added with 8 focused tests.
- PostgreSQL guard added for exact journal identity, reviewer, month-end timestamp, allowed debit/credit classifications, amount reconciliation, and immutable history including TRUNCATE denial.
- CI SQL regression extended for payroll accrual evidence.
- Prior PostgreSQL migrations 001–013 reported passed; migration 014 / latest accrual journal guard has not yet been accepted against hosted PostgreSQL.
- No production database migration or payroll payment was performed.

## Environment observations (2026-12-04)
- Shared VPS: root filesystem 313 GiB total, 226 GiB used (73%); RAM 15 GiB, 4.7 GiB available; swap 3 GiB fully used.
- Demo URL https://isusupro.lightworldtech.com/ returns HTTP 200.
- Commercial origin https://isusu-origin.lightworldtech.com/ returns HTTP 421; investigate TLS/SNI/server-name routing.
- Preview release exists under /opt/isusupro-preview; it is older than the latest repository payroll work.
- VPS does not contain a clean iSusuPro Git checkout in the initially checked app paths. Do not build from the old preview directory as if it were source.

## Next action (do immediately)
1. Inspect GitHub Actions workflow configuration and latest run history; trigger/repair verification for the current main commit if required.
2. Ensure a disposable PostgreSQL CI database executes migrations 001–014 plus scripts/test-accounting-cutoff-ci.sh and all API tests.
3. Fix SQL/migration failures and repeat until green; commit fixes and record workflow evidence.
4. Only after PostgreSQL acceptance, prepare an isolated staging release; do not migrate production.
