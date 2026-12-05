# Hubtel configuration and release acceptance

## Scope

The current deployment is a public synthetic preview with demo accounts. Do not enter real merchant credentials, send messages, or initiate financial transactions there. The settings pages show the required fields and an administrator-only provisioning inventory, not an enabled credential editor.

## Credential field mapping

Verified against the owner-supplied Hubtel API Authentication, Online Checkout, Direct Receive Money, Direct Send Money and SMS references dated 12 October 2026, and the existing Shiloh and Variety Groceries source integrations. No credentials were copied from those projects.

| Service | Administrator label | Provider meaning | Protected service credential slot |
| --- | --- | --- | --- |
| Collection | Payment API ID | Sales Basic Auth username | `hubtel-collection-api-id` |
| Collection | Payment API Key | Sales Basic Auth password | `hubtel-collection-api-key` |
| Collection | Merchant ID / Collection Account Number | Hosted checkout merchantAccountNumber and receive account | `hubtel-collection-account` |
| Disbursement | Disbursement API ID | Sales Basic Auth username authorized for payouts | `hubtel-disbursement-api-id` |
| Disbursement | Disbursement API Key | Sales Basic Auth password authorized for payouts | `hubtel-disbursement-api-key` |
| Disbursement | Disbursement Account Number | Outgoing payment funding account | `hubtel-disbursement-account` |
| SMS | SMS Client ID (API ID) | SMS Basic Auth username | `hubtel-sms-client-id` |
| SMS | SMS Client Secret (API Secret / Key) | SMS Basic Auth password | `hubtel-sms-client-secret` |
| SMS | SMS Sender ID | Approved sender name, maximum 11 characters | `hubtel-sms-sender-id` |

Payment IDs, checkout IDs and transaction IDs are individual transaction references, not an extra reusable credential in the reviewed API contracts. Do not equate credentials for different services merely because the same merchant can access them.

## Provisioning boundary

Design decision: dedicated per-instance systemd service credentials, not a public browser store, public repository, plaintext application JSON, or another application's configuration. The read-only API checks only protected credential file metadata; it does not read the values. A complete set of files is not validation of their contents. No provisioning or activation is performed by that endpoint. Before accepting secrets, deploy an authorized non-demo administrator environment, strong authentication, role separation, dedicated database, an approved secure secret-management mechanism and audited credential rotation. Neither secret values nor Basic Auth headers may enter application logs, audit entries, API responses or browser persistence. A real admin credential editor is still outstanding; the preview rejects submission.

## Independent acceptance gates

| Capability | Evidence required before enabling |
| --- | --- |
| Collection | Merchant entitlement for susu/microfinance, approved IPs and channels, bounded controlled checkout, matching provider status and internal receipt, exact amount and currency evidence |
| Disbursement | Approved disbursement account and scope, distinct authorization, confirmed recipient and limits, durable request identity, verified final provider status, reconciliation and duplicate prevention |
| Refund | Confirmed original provider order and refund permission, independent approval, exact final result and linked reversal evidence |
| SMS | Separate SMS Client ID and Secret, approved Sender ID, controlled authorized recipient, provider submission evidence and separate delivery status |
| OTP | Expiry, attempt limits, replay prevention, verified recipient, abuse controls and no secrets in logs |
| Accounting | Verified provider fees, gross and net amounts, settlement references and approved account mappings, independent reconciliation |
| Production | PostgreSQL provisioning, institutional isolation, approved merchant use, commercial security and financial acceptance |

Never infer activation or settlement from credential presence or an HTTP success alone. The current release intentionally exposes no live payment/SMS activation controls. Provider transport, credential entry, merchant validation, settlement, reconciliation and end-to-end tests are outstanding. Native application expansion remains deferred until the commercial core is accepted.
