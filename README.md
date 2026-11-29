# iSusuPro

A Ghanaian susu (rotating daily-savings) microfinance platform. One Next.js app serves **10 role portals** behind a single route with server-enforced role gating: Customer, Group Treasurer, Susu Agent, Branch Manager, Loan Officer, Teller, Field Supervisor, Accountant, Compliance Officer and System Admin.

## Architecture

| Layer | Location | Stack |
| --- | --- | --- |
| Web app | repo root | Next.js 16 (App Router), TypeScript, Tailwind, shadcn/ui, Zustand, Recharts, framer-motion |
| Domain API | `mini-services/isusu-api` | NestJS 11, Prisma 6 + SQLite (dev), JWT auth (bcrypt PIN), Swagger |
| AI routes | Next.js `/api/ai/*` | GLM chat / ASR / TTS via z-ai-web-dev-sdk |

- Money is stored as **integer pesewas** server-side and converted to GHS only at the persistence edge.
- The loan workflow is a **server-side state machine**: apply → officer advance ×4 (stage order enforced) → 5C appraisal → BM decision → admin review → disburse. Disbursement runs in one `prisma.$transaction` (wallet credit + txn + loan activation + pipeline stage + journal lines), so a journal failure can never leave money moved without books. Double payout is rejected.
- **JournalService** posts double-entry journals (unbalanced posts are refused, `JV-####` numbering, append-only reversals); **AuditService** records an append-only trail with the JWT-resolved actor.
- The client is **API-first with an honest demo fallback**: login and all money actions hit the API first and mirror the server response; if the API is unreachable, the app falls back to the local demo store and says so. Wallet balances hydrate from `GET /wallets`; the accountant and compliance portals read the server books (`GET /journal`, `GET /audit`) and post/reverse through the server.

## Quick start

```bash
# 1. Web app (port 3000)
npm install
npm run dev

# 2. Domain API (port 4000, prefix /api/v1)
cd mini-services/isusu-api
npm install
echo 'DATABASE_URL="file:/absolute/path/to/mini-services/isusu-api/db/custom.db"' > .env
npx prisma db push
ISUSU_ALLOW_DEMO_SEED=1 npx ts-node --transpile-only src/data/seed-db.ts   # wipes and reseeds
npm run dev

# 3. Verify
python3 scripts/test-domain-api.py    # 34-check server money-loop suite (assumes fresh seed)
python3 scripts/test-ai-routes.py     # 25-check AI routes suite (needs /tmp/render/test-voice.wav)
```

Swagger docs: `http://localhost:4000/api/v1/docs`

## Demo accounts

All 11 accounts exist in the API seed (bcrypt-hashed PIN `123456`). The login page's demo chips fill phone + PIN and label the flow; staff personas sync from the authenticated user on API login.

| Role | Portal | Phone |
| --- | --- | --- |
| Customer (Ama Mensah) | customer | `0241234567` |
| Customer (Kwame Asante) | customer | `0209876543` |
| Group Treasurer (Patricia Ampah) | treasurer | `0246677889` |
| Susu Agent (Emmanuel Osei) | agent | `0265566778` |
| Branch Manager (Nana Ampofo) | branch-manager | `0201110001` |
| Loan Officer (Efua Sarpong) | loan-officer | `0201110002` |
| Teller / Cashier (Yaw Antwi) | teller | `0201110003` |
| Field Supervisor (Abena Frimpong) | field-supervisor | `0201110004` |
| Accountant (Kwesi Nyarko) | accountant | `0201110005` |
| Compliance Officer (Gifty Owusu) | compliance-officer | `0201110006` |
| System Admin (Daniel Tetteh) | admin | `0278899001` |

## What is real vs. demo

**Real (server-enforced, tested):** JWT auth with bcrypt PINs and role guards (403s proven); the full loan pipeline and disbursement transaction; double-entry journals with server-side balance enforcement and append-only reversals; audit trail; Prisma persistence; wallet hydration and disbursement sync.

**Demo / scaffold (honest about it):** mobile-money rails are simulated — webhook routes exist but Hubtel/Paystack/MoMo live integration is pending; BoG regulatory returns in the compliance portal are demo data; KYC document flow is scaffolded.

## Production notes

- Swap SQLite for Postgres by changing the Prisma provider — no model changes needed.
- `mini-services/isusu-api/.env` and `db/` are gitignored on purpose; the seed script is idempotent (wipes and reseeds).
- `scripts/test-domain-api.py` assumes a freshly seeded DB (it is stateful end-to-end).
