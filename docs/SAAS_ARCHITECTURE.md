# iSusuPro SaaS architecture and execution gates

Owner direction (30 November 2026): permanent isolated demo, commercial SaaS with database per institution, subscriptions, managed subdomains or client hosting, and online/offline web and native clients. No real money, credentials or customer identities in the demo.

## Deployment model
- Existing isusupro.lightworldtech.com remains the synthetic QA preview. A future isolated resettable demo can exercise fictional transactions without provider traffic.
- Separate Lightworld control-plane database holds institution requests, subscription revisions, verified software billing evidence, provisioning attempts and device entitlement metadata, never member savings, loan balances, journals, payroll or merchant credentials.
- Managed customers receive an approved slug.isusupro.lightworldtech.com address, dedicated PostgreSQL database, restricted application identity, separate migration identity, unique application secrets and backup scope. Begin with separately isolated application instances; capacity and DNS/TLS provisioning require approved infrastructure. Branches share their own institution database only and require server-side branch authorization.
- Enterprise client-hosted deployments use signed release artifacts, an approved server/domain and equivalent migration, backup and security acceptance. The authoritative server must be reachable for online financial operations; no dependency on one staff computer remaining online.

## Subscription and billing
The proposed catalog is Free (1 branch, 0), Starter (3, 19900 pesewas/month), Growth (5, 39900), Professional (10, 69900), Enterprise (negotiated). Owner pricing approval and hosting cost review remain required. Mandatory security, audit, data export and future offline capture apply to all packages. Starter adds loans/field agents; Growth adds advanced accounting, SMS and multi-branch reporting; Professional adds payroll; Enterprise offers client hosting/custom domain. External fees are separate. Preserve approved immutable plan revisions and enforce features and branch limits on the server, including concurrent creation. Expired or downgraded subscriptions must preserve customer data and legally required access/export, not confiscate funds or automatically delete branches. Software subscription receipts are not tenant member deposits. Independently verify provider status before subscription activation; callback alone is insufficient.

## Onboarding and provisioning
1. Verify institution/contact ownership, approved plan, resource capacity and applicable permissions; collect minimal information in an authorized environment.
2. Transactionally reserve canonical slug and record idempotent request, plan revision and verified subscription evidence. Free accounts also require approval and capacity.
3. Dedicated provisioning service allocates database and role, migration identity, distinct secrets, approved host/TLS; applies verified migrations and verifies privileges and schema. Audit each step; retry only known safe operations, quarantine failures, never automatically delete customer data. No shared PostgreSQL changes without authorized administrator access.
4. Invite first administrator via expiring, one-time secure enrollment with MFA; no seeded demo credentials. Configure branches, roles, company and authorized provider credentials.
5. Require independent commercial security, institutional isolation, verified administrator and regulatory/merchant acceptance before enabling real operations. A paid subscription is insufficient by itself.

## Installation, offline and device activation
- One signed client release can enroll with multiple authorized workspaces (separately scoped local stores). Windows/macOS locally bundled signed installers; Android signed APK/Play Store; iOS signed App Store/approved managed distribution, TestFlight for QA. Existing unsigned iOS artifacts are not customer-installable releases.
- First activation/login online, discover or enter verified institution endpoint; validate server identity, bind institution/user/device, secure OS key storage, revocable enrollment and short-lived signed entitlements. Do not accept arbitrary untrusted hosts or reusable shared activation keys.
- Offline capture: encrypted device-scoped durable queue, immutable UUID, local sequence, timestamps and user/branch binding; limited session expiry and role authorization. Pending capture is visibly not an official receipt. Automatic/manual sync uses identical idempotency reference and server revalidation; duplicate/conflicting items need reviewed resolution. No offline external payment, settlement, disbursement, final approval or authoritative balances. Current shell caching and native QA clients do not implement offline financial sync yet.

## Current implementation and outstanding sequence
A. Five-package catalog and /plans planning UI, pure eligibility policy, branch/slug/hosting constraints and non-activating separate PostgreSQL workspace request registry. No actual signup, checkout or deployment worker.
B. Persistent approved catalog, subscription lifecycle, authenticated central administration and software billing proof.
C. Audited idempotent provisioning worker, resource allocation, domain/TLS, dedicated databases and backup/restore, secure initial administrator enrollment.
D. Server-side plan and branch enforcement, actual commercial financial acceptance and provider integration.
E. Device enrollment, signed releases, encrypted offline capture and conflict-safe sync, multi-device physical UAT.
F. Commercial release acceptance and support procedures. Remain on demo until all required gates pass.

Commercial security acceptance is currently blocked by remaining high-severity dependency advisories. PostgreSQL administrative access remains outstanding. Existing financial implementation blockers and professional review are not waived by SaaS architecture. Do not activate live financial services or publish credentials.
