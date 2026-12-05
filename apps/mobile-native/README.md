# iSusuPro independent mobile QA client

Expo / React Native customer-only foundation. Native components render the UI; no embedded browser or website redirect. It uses the permanent HTTPS demo (https://isusu-demo.lightworldtech.com) and only login, logout and authenticated read routes. The distinct QA package identifiers avoid overwriting the Capacitor shell.

Run `npm ci`, `npm test`, `npm run typecheck`, `npm run export:qa`. For an emulator or device, build the Expo development/native project with appropriate SDKs and signing. Exported JS bundles are **not installable APKs or IPAs**. No production account or personal data is permitted.

The client keeps its session only in memory, clears data on backgrounding or access failure, does not invent balances, and renders an unavailable legacy schedule explicitly. Tests use an injected fixture transport, not real accounts or financial transactions. Device lifecycle, TLS/redirect handling, accessibility, OS privacy/secure screen controls, signed release builds, other roles and all financial write paths require acceptance before commercial use.

The native QA client treats HTTP 402 as an institution subscription lock, clears local account/session state on protected-request denial, and directs the customer to their institution administrator. It does not select or pay institution packages. Actual private-workspace binding, full staff roles, server-enforced trial expiration, secure enrolment and store-signed releases remain commercial acceptance requirements.
