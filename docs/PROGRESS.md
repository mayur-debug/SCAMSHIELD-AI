# Project progress

## Phase 3 — completed December 10, 2026

Implemented the static web MVP with seven working scanners, explainable result/export views, opt-in minimal history, validated JSON import, JSON/CSV export, deletion and retention controls, personal dashboard/analytics, fraud awareness, privacy settings and install/offline support.

Text forms call engine 0.2.0. PNG/JPEG extraction uses local QR and English OCR workers. PDF.js extracts selectable text and supported link annotations through its dedicated worker. Strict file/dimension/page/text limits and cancellation apply. The production export includes same-origin processing assets and a per-page CSP.

| Check                          | Result                                                                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest                         | 148 tests passed across 4 files. Includes prior engine fixtures and new history, file policy and QR payload tests.                                                                  |
| Browser tests                  | 11 scenarios passed at the domain root and 11 under `/ScamShield-AI` in desktop Edge.                                                                                               |
| Offline                        | Message scans, QR decoding, selectable-text PDF extraction and actual English OCR passed with the browser context offline after cache preparation.                                  |
| Storage/privacy                | Default-off history, strict imports, export/delete, concurrent writes, quota failure, startup expiry, cross-tab clearing and absence of an OCR IndexedDB database were checked.     |
| Accessibility/layout           | Automated axe checks passed on text forms in light/dark themes, populated results and analytics. Keyboard skip navigation, a 390 px viewport and rendered screenshots were checked. |
| Install metadata               | Manifest scope/start URL, icon responses and the browser's manifest validation passed.                                                                                              |
| ESLint / TypeScript / Prettier | Passed. Type checks include browser test sources.                                                                                                                                   |
| Production export              | Passed at the root and project prefix. All routes are static. The default output is restored to a domain-root build.                                                                |
| Dependency audit               | `pnpm audit --prod --json` reported zero advisories.                                                                                                                                |

Dependencies added for current features include Tesseract.js 7.0.0, its English data package 1.0.0, PDF.js 6.5.438, jsQR 1.4.0, Zod 4, React Hook Form 7 and Recharts 3.11.3. Playwright, axe and QR fixture generation support browser tests. The optional Tesseract sponsorship install hook is explicitly disabled.

The file-tool cache is about 33 MB. Preparing it is a separate user action. Data-retention cleanup runs while the app opens or remains active. Decoders have browser-managed heaps, so the web platform cannot enforce a per-task hard heap cap. Validation currently covers Edge with narrow-viewport testing. Physical mobile devices, other browser engines, OS-level PWA installation, comprehensive manual accessibility and adversarial file testing remain unverified.

Next is Phase 4, starting with Android toolchain inspection and selection of a compatible Kotlin/Compose/Gradle/JDK set, then a native project and Kotlin engine parity against the shared fixtures.

## Phase 2 — completed December 10, 2026

Implemented the offline TypeScript fraud engine in one workspace package. It covers URL, message, email and job-offer requests, configurable weights, deduplicated scoring, fixed explanation/action templates, bounded validation and generic errors.

Versioned resources define 31 indicators, canonical output order, English patterns, feature settings and initial risk thresholds. Shared request/rule schemas and synthetic test vectors support the future Kotlin port. The result contract adds optional score contributions while preserving older summaries.

| Check                  | Result                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| Workspace installation | Passed using the existing pnpm cache. The new package reuses existing dependencies.                     |
| Vitest                 | 128 tests passed across 2 files, including 54 accepted and 10 rejected portable vectors.                |
| ESLint                 | Passed with no warnings.                                                                                |
| TypeScript             | Passed for the shared contract, engine and web app.                                                     |
| Prettier               | Passed.                                                                                                 |
| Production build       | Passed with local loopback access for the Next.js CSS worker. All web routes were statically generated. |

At this checkpoint, these results validated library behavior. Dataset-based detection metrics, browser engine execution and Kotlin parity were pending, and the web scanners presented previews. The Phase 3 section above records the subsequent web integration.

## Phase 1 checkpoint

Completed the pnpm workspace, static Next.js app, seven scanner previews, theme preference, result schema and local development checks.

| Check                   | Result                                                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependency installation | Completed. A repeat install with `--frozen-lockfile --offline` passed with the populated cache.                                               |
| ESLint and Prettier     | Passed.                                                                                                                                       |
| TypeScript              | Passed in the web app and shared contract package.                                                                                            |
| Vitest                  | 18 schema tests passed, including score boundaries, result method constraints and rejection of raw input fields.                              |
| Production build        | Passed with loopback access for the Turbopack PostCSS worker.                                                                                 |
| Export inspection       | Verified landing page, dashboard, 404 and all seven scanner pages. Dashboard links match the exported routes and scanner inputs are disabled. |

At this checkpoint, browser interaction, accessibility and offline behavior were outside these checks. The preview had no fraud engine, scan history, service worker or model. ESLint 9 was retained for the Next.js React lint plugin's declared compatibility and is deprecated.

The subsequent preview troubleshooting verified that the landing page rendered in the browser and the landing/dashboard routes returned HTTP 200.
