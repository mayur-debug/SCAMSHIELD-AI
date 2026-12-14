# Decisions

## Phase 7 accepts bounded signed data through explicit imports

User-approved local-file imports verify a bundled P-256 public key, domain-separated SHA-256/ECDSA signature, payload integrity, compatible engine version, dates, strict field/size limits and a monotonically increasing sequence. The private signing identity is outside the OneDrive workspace with restricted Windows permissions. Updates can change known indicator weights and Hindi/Gujarati phrase data; executable algorithms, English patterns, limits, models, external URLs and arbitrary regexes stay outside the update surface. This avoids adding a network permission, service or code-update mechanism.

Restore selects bundled rules while preserving the sequence watermark. Full data deletion resets it; no local-only mechanism can prevent privileged profile rollback or clock changes. Active saved envelopes are reverified before use and invalid/expired ones fall back with an explicit limitation. Native state serialization retains required `active: null` metadata. The additive optional summary field `rulePackVersion` records provenance while leaving old summaries valid.

Hindi/Gujarati matching and translated educational guidance use shared fixed resources and synthetic consistency tests. The assistant has topic/language choices without free-form chat, submission storage or LLM inference. English SMS ML is skipped for Hindi/Gujarati script. Human review and labeled regional evaluation remain necessary before accuracy or production-readiness claims.

## Phase 6 uses an explicit-action Manifest V3 extension

The extension reuses the existing URL rules with a small strict-TypeScript DOM interface and esbuild. It requests only `activeTab` and `storage`; it has no content scripts, host permissions or navigation listeners. Reading the current address and analyzing it are separate explicit actions. Warnings stay in the popup. This implements the roadmap's URL scope without adding persistent browsing access or inference/file-processing runtimes.

A module service worker serializes local preferences and summary history, rechecks consent during saves and reads durable storage for each operation. Strict own-page RPCs carry summaries only. The same version 1 summary fields permit manual exchange with web/Android; storage and consent remain independent. `chrome.storage.local` uses trusted-context access, with no sync or application encryption. Signed rule updates remain Phase 7; store publication remains a separate release task.

## Phase 5 keeps model assessments separate from rule scores

The first models are historical-data URL-phishing and English SMS-spam baselines. They have no calibrated current-world fraud probability. Successful inference adds bounded metadata and uses result method `hybrid`, while score/category/indicators remain entirely rule-derived. Model execution starts optional. Missing or incompatible models retain explained rules-only results.

Both models consume shared numeric features. Training-only IDF/scaling stays inside the model graph. This avoids shipping string tokenizers, third-party vocabulary files or a Python service to clients. ONNX Runtime 1.31.1 is matched across Python, browser WASM and Android. Python and Android runtime telemetry is explicitly disabled. Browser workers receive numeric features and fetch only same-origin public assets.

## Android isolates PDF parsing

An isolated service receives only a read-only PDF descriptor and exchanges bounded text or rendered-page pipes. Timeouts and cancellation terminate that process. API 35+ supplies native text/link extraction; earlier devices and image-only pages use bundled English OCR. This avoids shipping another general PDF parser in the main process. Device testing remains necessary across supported versions.

## Android uses manual injection and encrypted files

The application owns one engine, processor and repository. ViewModels expose StateFlow; a repository mutex and atomic file writes serialize summary updates. Preferences use DataStore and AES-256-GCM history uses an Android Keystore key. This satisfies the no-database constraint without adding Hilt or a background scheduler for the small Phase 4 dependency graph. Models and optional updates belong to later phases.

## Phase 2 uses one engine package

`packages/fraud-engine` contains input validation, URL features, English text rules and scoring in separate modules. Keeping them in one package reduces workspace configuration while providing a single API for the future web and extension integrations.

The versioned JSON specification holds rule IDs, canonical ordering, weights, patterns, feature settings and explanations. The algorithm is documented alongside it. Schema and fixture checks detect specification drift before a build is shipped.

## Scores expose their contributions

Each detected rule contributes once, with a visible weight. The score caps at 100 and uses the initial requested risk bands. Defaults remain uncalibrated until suitable labeled data supports evaluation. Per-call weight overrides are bounded and validated.

## Results minimize retained data

Results contain fixed explanation and action templates. Submissions and matched snippets stay out of the returned summary. Phase 3 stores an even smaller opt-in history record containing only IDs, types, timestamps, scores, categories, engine versions and methods.

The optional indicator weight field extends the original result schema while allowing older summaries to validate.

## Shared fixtures precede the Kotlin implementation

Both accepted and rejected input vectors are JSON files. The future Kotlin engine will compare indicator IDs, scores and categories exactly. Phase 2 verifies the TypeScript implementation against those fixtures.

## Phase 3 processing stays in the browser

Tesseract, jsQR and PDF.js process selected content locally. Tesseract's database cache is disabled, and worker/model/font assets are bundled from npm packages. PDF.js uses its supported browser API to manage a dedicated parser worker. Image tasks use a separate worker.

## Public offline assets have two caches

The app shell cache supports text scans. A separate preparation action downloads the larger file tools. Static requests use allowlisted, parameter-free cache keys. Synthetic responses preserve request URLs because Turbopack workers carry bootstrap data in their query parameters.

Next 16.5.1 exports nested segment data while its router requests flattened names. Static build aliases preserve navigation on hosts with ordinary file serving. Existing app tabs keep the active service-worker version until they close, allowing the next completed cache to activate afterward.

## History mutations use a browser lock

One versioned LocalStorage envelope keeps consent, retention and summaries together. Web Locks serialize changes across tabs. Strict schemas limit imported records to the documented summary fields. Browsers without Web Locks retain scanning and report the history-storage limitation.
