# Hubtel integration contract (iSusuPro)

Last reviewed: 2026-12-06

Provider documentation revision: 27 Nov 2026  
Status: adapter contract updated; sandbox/live acceptance and NestJS financial integration remain incomplete.

## Credentials and account identifiers

Use the Hubtel payment credentials, not the older SMS Client ID / Client Secret pair:

- `HUBTEL_API_ID`
- `HUBTEL_API_KEY`
- `HUBTEL_COLLECTION_ACCOUNT` — collection account used for Receive Money and collection status.
- `HUBTEL_DISBURSEMENT_ACCOUNT` — prepaid account used for Send Money, bank payouts and payout status.
- `HUBTEL_MODE=sandbox` (current supported test mode) or `HUBTEL_MODE=live` (legacy route only under an additional production-only opt-in)

Sandbox API ID and key are available in Workbench → Test keys. Production credentials and account identifiers must be provisioned by Hubtel. Do not place them in source control, local JSON settings, browser storage, or support logs. Use an approved server-side secret store. The legacy Next.js adapter enables sandbox only when all required values and the mode are explicit. A legacy live mode additionally requires NODE_ENV=production and ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS=1; do not set that flag. The production proxy still blocks all payment routes. Real-money processing must move to the durable, authenticated NestJS payment API before any live enablement.

## v1 endpoints

| Operation | Production host/path | Sandbox service path |
|---|---|---|
| Receive MoMo | `https://rmp.hubtel.com/merchantaccount/merchants/{collectionAccount}/receive/mobilemoney` | `https://developers.hubtel.com/sandbox/v1/rmp/merchantaccount/merchants/{collectionAccount}/receive/mobilemoney` |
| Send MoMo | `https://smp.hubtel.com/api/merchants/{disbursementAccount}/send/mobilemoney` | `https://developers.hubtel.com/sandbox/v1/smp/api/merchants/{disbursementAccount}/send/mobilemoney` |
| Send to bank | `https://smp.hubtel.com/api/merchants/{disbursementAccount}/send/bank/gh/{bankCode}` | `https://developers.hubtel.com/sandbox/v1/smp/api/merchants/{disbursementAccount}/send/bank/gh/{bankCode}` |
| Collection status | `https://api-txnstatus.hubtel.com/transactions/{collectionAccount}/status?clientReference=...` | `https://developers.hubtel.com/sandbox/v1/api-txnstatus/transactions/{collectionAccount}/status?clientReference=...` |
| Payout status | `https://smrsc.hubtel.com/api/merchants/{disbursementAccount}/transactions/status?clientReference=...` | `https://developers.hubtel.com/sandbox/v1/smrsc/api/merchants/{disbursementAccount}/transactions/status?clientReference=...` |

All calls use HTTP Basic authentication with API ID as username and API Key as password.

## Request and reconciliation rules

- Amounts are GHS decimal values with at most two decimal places, not pesewas.
- Phone numbers are sent in international format (for Ghana, `233XXXXXXXXX`).
- Channel values are `mtn-gh`, `vodafone-gh` (Telecel), and `tigo-gh` (AT Money).
- Every request must use a unique alphanumeric `ClientReference` of at most 36 characters. Never reuse a reference, including after a timeout.
- A `0001` response means pending. Do not credit a wallet or post a journal from the initiation response.
- If the initiation call times out or returns an inconclusive server response, retain a pending/unknown intent and reconcile by the same ClientReference. Never retry with a new reference until the original outcome is resolved.
- A collection status of `Unpaid` is still pending; `Paid` is success; `Refunded` is a separate terminal refund state.
- A payout response can remain pending; query the payout status service by ClientReference when the final callback is absent.
- Status responses use `currencyCode`, which the official example permits to be null. Missing or null currency remains a reconciliation exception; do not assume GHS from the intent. An unbound collection requires explicit matching original client reference and a distinct confirmed provider transaction ID. The new mock recovery workflow does not redispatch.
- The provider's documented direct refund endpoint supports full mobile-money refunds within 45 days; partial refund review records are not evidence that Hubtel can execute partial refunds. Confirm supported payment types and provider acceptance before enabling actual refund execution.

## Callback security

Hubtel v1 production callbacks do not define a verifiable signature contract. A callback is a notification, not proof of payment:

1. Validate the callback structure and ClientReference.
2. Match it to a previously persisted intent.
3. Query the authenticated Hubtel status endpoint using that ClientReference.
4. Compare provider-confirmed amount, currency and transaction identity.
5. Apply the settlement exactly once in a database transaction with an immutable audit record.
6. Enforce Hubtel's documented source-IP allowlist at trusted ingress. Do not trust an arbitrary forwarded-IP header in application code.

Sandbox normal callbacks include `Hubtel-Signature`, but integration-check callbacks do not. Do not treat that sandbox header as a production authentication mechanism.

Hubtel requires production server public IPv4 addresses to be allowlisted for payment, payout and status services. Up to four IPv4 addresses can be registered per service; domain names are not accepted. Confirm the actual static outbound address from the same runtime that makes the requests.

## Sandbox acceptance numbers

Use only against the Hubtel sandbox:

| Number | Expected outcome |
|---|---|
| `233240000001` | Customer approves; success callback |
| `233240000002` | Insufficient funds; failed |
| `233240000003` | Customer declines; failed |
| `233240000004` | No response; expires |
| `233240000005` | Payment succeeds but callback is lost; status reconciliation must find success |
| `233240000006` | Duplicate callback; settlement must occur once |
| `233240000007` | Out-of-order late pending callback; success must remain terminal |
| `233240000008` | Not a mobile-money wallet; request rejected |

## iSusuPro release gates

The updated adapter is not permission to process real funds. Production payment routes remain fail-closed until all of the following exist:

- PostgreSQL-backed payment intents and provider event records (not process-memory maps).
- Database uniqueness for ClientReference/idempotency and durable webhook deduplication.
- Authenticated NestJS collection/disbursement endpoints with role and institution checks.
- Transactional wallet, loan, cash-clearing and general-ledger settlement.
- Maker-checker approval for disbursements and verified bank-account ownership.
- Refund/reversal handling and daily provider-to-ledger reconciliation.
- Sandbox integration checks for success, failure, duplicate callback, late pending callback and lost callback.
- Approved secret storage, Hubtel production credentials and static IPv4 allowlisting.
- Physical-device UAT and controlled pilot approval.

Until these gates pass, `src/proxy.ts` must continue to block live payment, KYC and AI routes in production. The legacy Next.js in-memory payment ledger must not be used for production settlement.

## Official references

- https://developers.hubtel.com/docs/testing
- https://developers.hubtel.com/docs/networking
- https://developers.hubtel.com/openapi/sandbox-v1.json

- https://developers.hubtel.com/docs/api/v1/transaction-status/get-transaction-status
- https://developers.hubtel.com/docs/api/v1/transaction-status

## Bounded recovery pass (disposable CI)

The internal recovery pass discovers processing sandbox collections with a recorded original dispatch claim, walks them by stable ID cursor, and performs only the existing independent original-reference status checks with explicit mock transport. No automatic redispatch is possible. It records attempted, deferred and confirmed synthetic settlement outcomes using the existing audit trail. Unpaid, unknown, mismatched or unavailable status leaves the collection unresolved. A later pass can retry it; previously settled rows are excluded. The pass is not a running scheduler, public route, production recovery service or commercial settlement authority. Production commissioning still requires account-bound credentials and independently verified provider acceptance.

## Provider contract distinction — reviewed 9 December 2026

The documented [refund endpoint](https://developers.hubtel.com/docs/api/v1/refunds/refund-transaction) is for a full completed mobile-money refund within 45 days. Partial Hubtel reviews may remain as investigation records but cannot post through the synthetic refund settlement path. The amount and time boundary is tested in the application and PostgreSQL. Actual Hubtel refund commissioning additionally needs the provider order identifier, verified payment method and approved merchant capability. The [payout status API](https://developers.hubtel.com/docs/api/v1/send-money/get-payout-status) uses the disbursement account, not the collection account. It returns the original client reference, transaction ID, amount, fee, channel and recipient. The documented example omits currency; do not infer currency or destination ownership from the response alone. No live payout adapter or external posting authority is enabled.

## External loan payout status contract (9 December 2026)

The [official status API](https://developers.hubtel.com/docs/api/v1/send-money/get-payout-status) uses a dedicated disbursement account and the original client reference, not a collection endpoint. A separate read-only status projector validates the documented mobile-money response schema, terminal status, exact minor-unit amount, bounded provider fee, original client reference, known transaction ID (when present), network reference, channel and recipient. Its input binds a reviewed loan quote, appraisal, approval and destination evidence identifier; it returns only normalized reference/amount evidence and hashes. The published response does not contain currency; the projector explicitly records missing currency evidence instead of guessing GHS. No provider transport, dispatch, raw recipient storage, ownership verification, loan status change, wallet credit or accounting entry is implemented here. Bank destination schema, verified merchant/account context, durable dispatch and status transport, consent and independent settlement acceptance remain required. Keep the external payout route disabled until those requirements are met.

### Synthetic payout transport

The sandbox client separates registered-name verification on the collection account (rnv), payout initiation on the disbursement account (smp), and independent original-reference status queries (smrsc), using the documented sandbox prefix mapping. It requires explicit injected transport, documented MTN test numbers, distinct configured accounts, and exact normalized registered-name evidence. A name match is not proof of ownership or consent. Acknowledgements (including 0000) are never settlement proof; missing responses remain unknown and the client never retries a send. The current implementation does not persist dispatch claims or expose a live endpoint. Do not connect the initiation function to a controller until durable claim, destination consent and accounting integration are completed. The actual sandbox account capability must still be tested with merchant credentials.

### Stable original payout binding

Synthetic initiation and independent recovery now require the same stable claim hash over the reviewed terms, destination evidence, original reference, collection and disbursement merchant account identities and callback URL. An acknowledgement reference may be learned later without changing the original binding; the status projector still checks that reference when present. A changed merchant account or reviewed term is rejected before transport. The binding contains no raw recipient or credentials. This is claim material only: it does not persist a dispatch claim, prove destination consent, authorize settlement, or prevent retries by itself. Durable storage, once-only dispatch and accounting acceptance remain required.

### Claimed dispatch and independent recovery rehearsal

The internal disposable PostgreSQL fixture path now validates the borrower and reviewed loan terms, commits the original binding before the injected payout POST, and refuses repeat sends even after ambiguous interruption. Recovery uses the original caller-retained terms and the durable claim, performs only the independent status GET, and binds the provider acknowledgement once. The returned status projection is not settlement evidence or financial authority; no loan activation, wallet credit, ledger entry or live provider endpoint is enabled. Protected durable destination/source retention and independent account/currency acceptance are still needed before commercial commissioning.

### Persistent synthetic status observations

Original-reference recovery retains append-only normalized provider status observations and a payload digest, deduplicated by claim and payload. Missing currency remains explicitly missing; a later changed response is retained separately and cannot rewrite the original. The database requires the acknowledgement reference and reviewed amount to match. No raw phone, provider payload, credentials, loan activation, wallet credit or journal posting is stored by this observation path. Fee-cap validation remains in the synthetic projector, and independent commercial settlement acceptance is still required.
