# Architecture

Phase 7 adds shared bounded Hindi/Gujarati phrase data and three-language guidance templates. Engine 0.7.0 merges regional indicators with the existing English rules and records `rulePackVersion` separately. A common signed-data contract, public trust record and fixtures support local file imports in TypeScript and Kotlin. Web Locks, the extension worker queue and Android `AtomicFile`/mutex serialize their respective state. No updater fetches data or submits content. See [advanced architecture and limits](ADVANCED_FEATURES.md).

```text
apps/web                 Next.js App Router and static UI
apps/browser-extension   Manifest V3 popup, settings and storage service worker
apps/android/engine      Pure Kotlin rules and summary policy
apps/android/app         Native Compose UI, extraction and storage
packages/shared-types    TypeScript result types and portable JSON Schema
packages/fraud-engine    Offline TypeScript validation, features, text rules and scoring
resources                Versioned rules, request schema and synthetic parity fixtures
docs                     Architecture, roadmap, security and deployment
ai                       Bounded offline Python training and evaluation
resources/ml             Versioned numeric preprocessing contract
resources/models         Small evaluated ONNX models, manifests and provenance
```

Next.js prebuilds the landing page, dashboard, scanners and personal workspace routes. Deployment needs only hosted static files. Client components handle input, local processing and optional summary storage. React renders submitted values as text. The build bundles processing resources and generates versioned offline caches.

The browser extension reuses the TypeScript URL engine directly. Android implements equivalent Kotlin rules with the same versioned JSON specifications, thresholds and synthetic expected-output fixtures. The schema is portable so Android can consume the contract without executing TypeScript. Ajv validates schemas in tests and is absent from the app's runtime imports. Scan types are checked for drift. Shared accepted and rejected input fixtures define expected indicator IDs, integer scores and categories.

The Phase 2 engine uses bounded, synchronous local processing and returns fixed explanation templates and summary metadata. Its public API is documented in [the fraud engine guide](FRAUD_ENGINE.md). Phase 3 connects its API to all web scanners. Image extraction runs in task workers. PDF.js uses its browser-facing API with a dedicated parsing worker. [The web MVP guide](WEB_MVP.md) defines input limits and lifecycle details.

Core analysis evaluates user-selected input on-device and leaves submitted destinations unopened. The web app caches its shell and bundled detection assets using Cache Storage. Larger file-tool assets have a separate preparation action. Android bundles its baseline rules and offline OCR/QR assets. Future optional rule updates will verify signatures and content integrity before replacing bundled defaults.

Web preferences and opt-in bounded summaries use LocalStorage. Web Locks serialize history changes across tabs. Strict schemas constrain imported summaries. Android preferences use DataStore and history uses encrypted private internal files with a Keystore-managed key. The extension uses a separate `chrome.storage.local` envelope with a serialized module-worker repository, trusted-context access, default-off consent and strict summary imports. It never sends raw URLs to that worker. Only `activeTab` and `storage` are requested; no content scripts or host permissions are present. See [extension setup and boundaries](BROWSER_EXTENSION.md).

Python prepares and evaluates models separately. Phase 5 bundles URL and SMS classifiers with a versioned numeric feature contract and shared portability fixtures. Browser WASM and Android ONNX Runtime execute the models locally. Model assessments are optional and separate from the unchanged rule score. A third browser cache prepares public ML assets independently of file tools. Rules remain available when models are disabled or fail. See [the ML pipeline](ML_PIPELINE.md).

Node.js 24 covers the Next.js runtime and development tooling. The Android guide documents the selected Gradle, JDK, Kotlin and Compose versions. The web build remains independent of the Android toolchain.
