# iSusuPro independently bundled desktop QA

Local React UI inside Tauri. Shares the mobile client's validated read-only API contract. The Rust command fixes the preview origin, exact supported request methods and paths, limits responses and disallows redirects. There is no broad network, shell or filesystem capability. No browser CORS relaxation is required.

`npm ci`, `npm run typecheck`, `npm run build`, `npm run tauri -- dev` or `npm run tauri -- build --bundles nsis` on Windows / `--bundles dmg` on macOS. Native toolchain and signing requirements apply. This is customer-only synthetic QA; no real funds, personal information or production operation. Device-level acceptance and signed installers are not yet verified.
