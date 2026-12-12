# Project progress

## Phase 5 — baseline implemented December 12, 2026

Built an offline Python training/evaluation package and two optional local classifiers. UCI PhiUSIIL provides URL-phishing labels, and UCI SMS Spam Collection provides spam/ham labels. Sources, attribution, label mapping and archive checksums are recorded. Raw data, environments and run folders stay ignored by Git. No application scans are collected, and no dataset URL is visited.

The pipeline bounds archive/field/row/input sizes, removes duplicate/conflicting identities, and separates URL registrable domains and normalized SMS templates across seeded train/validation/test groups. Three URL classifiers and two SMS classifiers were compared using validation data. Model and threshold selection precede held-out testing. The exported random forest is 218,439 bytes; SMS logistic regression is 17,041 bytes. Complete metrics, split fingerprints, candidate comparisons and measured CPU/RSS snapshots are in `resources/models/*-report.json`, with confusion plots and runtime benchmark records under `docs`.

URL test F1 was 0.994846 on 46,936 records, and SMS test F1 was 0.915385 on 1,030 records. These are historical single-corpus benchmark results, not current real-world fraud-accuracy estimates. SMS spam does not establish fraud. Corpus artifacts, remaining paraphrase overlap, temporal shift and independent-corpus performance remain unresolved. Recruitment data from a Kaggle mirror was investigated but not used because original-source rights/provenance need further confirmation.

Shared preprocessing 1.0.0 defines 25 URL features and 2,048 hashed SMS features. ONNX Runtime 1.31.1 is matched across Python, browser WASM and Android. Model files have bounded manifests and SHA-256 checks. Optional successful inference adds a separate classification and `hybrid` method/model-version metadata. The existing rule score, category, indicators and weights stay unchanged. Missing, corrupt, incompatible or unsupported model execution retains a rules-only result. Hybrid summary imports remain strict and retain no model signal or original content. Python/Android ONNX telemetry is explicitly disabled; Android retains no network permission.

| Check                      | Actual result                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Python                     | 17 pytest cases passed. Ruff lint and formatting passed. A local Python 3.12 environment and complete dependency lock were prepared.                                                                                                                                                                             |
| TypeScript                 | 167 Vitest cases passed across 5 files. ESLint and strict type checks passed. Includes model preprocessing, score preservation, prediction-field whitelisting and hybrid-summary privacy.                                                                                                                        |
| Kotlin / Android JVM       | 14 engine/history/feature tests plus 2 stream-limit tests passed. Shared rule fixtures and 12 model feature vectors were checked.                                                                                                                                                                                |
| Runtime consistency        | Python CPU, Node-hosted WASM and Android matched all 12 synthetic ONNX output cases within `5e-5`; numeric feature tolerance was `1e-6`. These are portability checks, not accuracy evaluation.                                                                                                                  |
| Browser                    | 14 scenarios passed at the domain root and 14 under `/ScamShield-AI`. Optional URL/SMS inference worked offline; corrupt models fell back to rules; cancellation, history metadata/content exclusion and complete cache clearing passed. Existing OCR/PDF, storage, accessibility and layout checks also passed. |
| Android device tests       | 13 cases passed, 0 skipped, on the API 35 AOSP x86_64 emulator with Wi-Fi/mobile data disabled, including ONNX parity and optional-model UI with unchanged rule scores. Physical phones remain unverified.                                                                                                       |
| Builds                     | Static exports passed at both paths. Final output was restored to a domain-root build. Android debug application/test APKs assembled; the final application APK built with cached dependencies and passed v2 signature verification.                                                                             |
| Android lint / permissions | 0 errors, 13 dependency-update warnings. Final APK permissions remain camera and an app-local signature permission; no network, SMS, contacts or broad storage permission is present.                                                                                                                            |
| Packaging / performance    | Browser ML assets are separately cached, about 15 MB. Universal debug APK size is 221,301,784 bytes, largely native runtime/decoder libraries; model weights total 235,480 bytes. Python, WASM and emulator timing/RSS records are documented without claiming physical-device performance.                      |

An initial sandboxed web build cached a PostCSS loopback error; removing only the generated Turbopack cache and building with loopback access resolved it. A project-prefix cross-tab test initially read one tab's local storage before asynchronous propagation completed. Its assertion now waits for both tabs to agree on both records; five repeated checks and both full suites passed. The application's Web Locks persistence code was unchanged.

The optional ML cache preserves same-origin OCR/PDF paths, disabled Tesseract database caching, strict history validation and query-preserving offline worker responses. No hosting, publication, paid service, fraud-model server, multilingual classifier or browser extension was introduced.

See [the ML pipeline](ML_PIPELINE.md) and [dataset provenance](DATASETS.md) for reproduction and practical limitations. Next is physical-phone verification of the new APK, then Phase 6's user-initiated browser extension. Independent/temporal evaluation, calibration and provenance-cleared recruitment/email training remain future model work.

## Phase 4 — completed December 11, 2026

Implemented `apps/android` with a pure Kotlin engine and a Compose Material 3 application. The dashboard, seven scanner types, explained results and JSON export, educational guidance, privacy settings, theme controls, opt-in history and summary analytics run locally. CameraX handles user-initiated QR capture. Bundled ML Kit models decode QR images and recognize English text. Shared text and granted PNG/JPEG/PDF files require user review and an explicit processing action.

PDFs use a non-exported isolated service, bounded page exchanges and cancellation cleanup. Android 15+ extracts native text and links; image-only pages use OCR. The older-OS OCR fallback is implemented but has not been run on an older device. History uses DataStore preferences, atomic AES-256-GCM files and an Android Keystore key. Summary imports are strict, retention is bounded, and deletion/reset controls are present. Network permissions, cloud backup and device-transfer data are excluded from the application manifest/configuration.

The approved portable SDK setup prepared JDK 21, Gradle 8.13, API 36 build components and an API 35 AOSP emulator. AGP 8.13.2, Kotlin 2.3.0, Compose BOM 2025.12.01, CameraX 1.5.3, bundled barcode scanning 17.3.0 and English text recognition 16.0.1 support this phase. Toolchains, caches, generated assets, signing files and APK outputs are ignored by Git. See [Android setup and architecture](ANDROID_ARCHITECTURE.md) for build, preview and installation commands.

| Check                            | Actual result                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kotlin engine/history tests      | 11 JUnit tests passed. Parity covers 58 accepted and 10 rejected shared vectors, including four new Unicode-spacing and URL cases.                                                                                                                                                                                                                |
| Android stream-limit unit tests  | 2 tests passed for exact-size and oversized reads.                                                                                                                                                                                                                                                                                                |
| Offline emulator instrumentation | 11 tests passed, 0 skipped on API 35 AOSP x86_64 with Wi-Fi and mobile data disabled. Android ICU parity, bundled QR/OCR, native-text and image-only PDFs, page-limit rejection/temporary cleanup, Keystore history/consent/delete/reset, manifest permissions, shared-text review/results, history settings and CameraX bind/close were checked. |
| Android build                    | Debug application and test APKs assembled successfully. The final Gradle build/test run used `--offline` with the populated dependency cache.                                                                                                                                                                                                     |
| Android lint                     | 0 errors and 12 dependency-version update warnings. The selected compatible versions remain pinned; warnings are retained in the report.                                                                                                                                                                                                          |
| APK inspection                   | The built APK includes the rule specification and OCR model assets. Permissions are camera plus an application-local signature permission; network, SMS, contacts and broad storage permissions are absent.                                                                                                                                       |
| Web regression                   | All 152 Vitest tests passed after extending shared fixtures. ESLint, TypeScript and Prettier passed. Web production-processing scripts were unchanged.                                                                                                                                                                                            |

Device testing exposed an invalid isolated-service instance name, corrected to an identifier-safe UUID. UI lifecycle tests exposed launcher metadata being removed during private-intent cleanup; launcher identity is now preserved while shared payloads are discarded. All emulator tests passed after both fixes. APK signature verification passed using v2 signing. A subsequent direct cold launch returned success in about 6.9 seconds, but the emulator displayed a System UI unresponsive dialog during the manual preview. The System UI dialog was cleared and the home screen rendered normally afterward. This host has about 6 GB RAM and uses software graphics; the preview is not evidence of smooth physical-device performance.

Scores remain uncalibrated English heuristics. The camera test checks permission and lifecycle binding with an emulated camera; physical QR capture, OEM behavior, API 26–34 execution, full manual accessibility, adversarial file evaluation and release signing/publication remain unverified. ML Kit cancellation and external-provider reads are cooperative; native allocations have no app-enforced hard heap cap. A cancelled model task retains ownership until completion before another file-model request is allowed.

The next roadmap phase is licensed dataset selection, offline training and measured evaluation. No fraud-model runtime or future-phase dependency was added here.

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
