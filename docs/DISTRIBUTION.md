# Software distribution

The owner-approved central download origin is `https://dist.lightworldtech.com`. The product namespace is `/downloads/isusupro/`, with `desktop/windows`, `desktop/macos`, `desktop/linux`, `mobile/android` and `mobile/ios` reserved for future verified releases. Existing unrelated update trees are not exposed by this host.

## Current public contract

`GET /downloads/isusupro/manifest.json` returns a version-1 commercial release inventory with `product: isusupro`, `channel: commercial`, `status: not_published` and an empty `releases` array. This is a status endpoint, not an auto-update authority. No binary URLs are advertised. Directory indexes, unknown paths and mutation methods are denied; only the landing text and manifest are currently served over HTTPS.

## Publication gates

Build on GitHub CI, verify exact commit and successful checks, produce platform-specific signed installers or official store distribution, verify checksums and signatures independently, and pass the commercial security and workspace/device enrollment gates. Do not publish unsigned QA installers as commercial binaries. Add explicit approved file routes and a versioned release manifest only after these checks. Define a signed update contract before implementing native auto-update. Retain only approved distribution artifacts on the host, with a documented rollback and revocation process. iOS distribution must comply with Apple signing and distribution requirements.

## Current-state verification

Run `python3 scripts/test-distribution-preview.py` for offline regression tests, then `python3 scripts/check-distribution-preview.py` from an authorized environment with public DNS and HTTPS access. The latter requires a valid TLS chain, exact empty commercial manifest, no-store, HTTP 404 for unpublished paths and HTTP 405 for POST. No binary is uploaded or downloaded. When a commercial publication is eventually approved, revise this intentionally fail-closed preview checker together with the signed manifest contract.

## Human-facing download centre
The distribution host root is a separate static, no-script, no-form landing page built from `apps/distribution-web`. It displays five unavailable platform slots and links only to the existing product website, synthetic demo and machine-readable manifest. The product website links to the landing rather than raw JSON. CI packages the two static files separately with SHA-256; deploy only those verified files into a root-owned isolated release directory, allowlist `/` and `/distribution.css` in the dedicated nginx virtual host, and keep the manifest and unpublished path/method denials unchanged. Never expose the existing unrelated `updates` tree. Until deployed, the older plain-text root remains valid. No QA or commercial binary publication is authorized by this change.
