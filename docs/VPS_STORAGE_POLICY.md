# iSusuPro VPS storage and release policy
Owner directive: 2026-12-03. Applies to the iSusuPro product, its independently deployed synthetic demo, subscription callback pilot, storefront, distribution and status surfaces. The private shared SaaS Central repository has its own policy; this product never cleans other projects.

## Storage thresholds
| Root filesystem utilization | Operating rule |
| --- | --- |
| Below 65% | Healthy |
| 65–75% | Monitor |
| 75–85% | Warning and proactive verified maintenance |
| 85–90% | Mandatory verified cleanup |
| 90% and above | Critical incident; defer discretionary VPS builds |
Apply the existing shared capacity guard and deployment lock. No threshold authorizes removal of protected data.

## GitHub is authoritative
Keep the canonical source and all unique local changes, ignored/untracked development files and unpushed commits. Use hosted CI for builds, tests, security and native packaging. Deploy checksum-verified ready-to-run artifacts only. No production build trees or dependency installation on the VPS unless explicitly permitted and isolated. Repository visibility remains unchanged.

Every deployable release must have a durable, versioned GitHub release with exact source SHA, successful required CI gates, checksum manifest, release notes and compatible recovery instructions. An Actions download expiring in the future is not durable recovery. Before pruning a historical runtime, independently download the permanent release assets, verify their checksums against the original CI manifests, record a private receipt and confirm exact tag and asset digests still match. No databases (including preview fixtures), customer data, environment/configuration, credentials, logs or signing keys in release assets. Label synthetic/unsigned QA releases clearly; no implication of commercial approval. Keep public release assets limited to approved code and verified binaries; native Windows/macOS/Android/iOS artifacts require exact release manifests and signing as applicable.

## Retention
For each required environment retain current and previous verified compatible rollback runtime. Keep additional versions only for a documented investigation, migration, dependency or unresolved recovery proof. Preserve backups, database volumes, media, customer/financial/audit records, certificates and credentials, private configuration, active dependencies, and all unfinished source. No backup retention reductions without secure off-server recovery proof and authorization. The current preview database is independent of runtime release directories.

## Existing maintenance integration
Use the established iSusuPro retention service, pointer watcher and hourly timer with shared deployment lock. Do not create a competing server-wide job. Verify live service identity, health, database compatibility, Git history, immutable remote recovery asset checksums, all process/open file/config/symlink and mount dependencies. Missing or ambiguous evidence is HOLD. A dry run must not remove files or mutate active/rollback registration. Recheck references just before cleanup. No global Docker pruning, wildcard deletion, force-removal of dirty worktrees or unverified archive deletion. Use Git worktree removal for clean remote-preserved registered worktrees, and only proven reproducible inactive generated outputs for temporary cleanup. Record exact paths, allocated bytes, reasons, before/after disk usage and health privately. Existing logs/audit evidence are retained; log rotation must follow the shared journald/project policy, not delete audit trails.

## Acceptance and known gaps
After cleanup verify public HTTPS, API/database, active units/timers, read-only authorized authentication/critical workflow checks where available, backup integrity and rollback artifact recovery. Distinguish checks not run from success. Production customer launch, signed native distribution and off-server database recovery are separate acceptance gates. Existing public demo is synthetic, callback pilot does not authorize real payments. Older pilot security failures require explicit review; retain both callback runtimes. Private operational evidence remains outside the public repository.
