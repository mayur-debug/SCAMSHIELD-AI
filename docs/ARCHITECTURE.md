# Architecture

```text
apps/web                 Next.js App Router and static UI
packages/shared-types    TypeScript result types and portable JSON Schema
packages/fraud-engine    Offline TypeScript validation, features, text rules and scoring
resources                Versioned rules, request schema and synthetic parity fixtures
docs                     Architecture, roadmap, security and deployment
```

Next.js prebuilds the landing page, dashboard, scanners and personal workspace routes. Deployment needs only hosted static files. Client components handle input, local processing and optional summary storage. React renders submitted values as text. The build bundles processing resources and generates versioned offline caches.

The browser extension will reuse the TypeScript engine. Android will implement equivalent Kotlin rules with the same versioned JSON specifications, thresholds and synthetic expected-output fixtures. The schema is portable so Android can consume the contract without executing TypeScript. Ajv validates schemas in tests and is absent from the app's runtime imports. Scan types are checked for drift. Shared accepted and rejected input fixtures define expected indicator IDs, integer scores and categories.

The Phase 2 engine uses bounded, synchronous local processing and returns fixed explanation templates and summary metadata. Its public API is documented in [the fraud engine guide](FRAUD_ENGINE.md). Phase 3 connects its API to all web scanners. Image extraction runs in task workers. PDF.js uses its browser-facing API with a dedicated parsing worker. [The web MVP guide](WEB_MVP.md) defines input limits and lifecycle details.

Core analysis evaluates user-selected input on-device and leaves submitted destinations unopened. The web app caches its shell and bundled detection assets using Cache Storage. Larger file-tool assets have a separate preparation action. Android will bundle its baseline rules and compatible offline processing assets. Future optional rule updates will verify signatures and content integrity before replacing bundled defaults.

Web preferences and opt-in bounded summaries use LocalStorage. Web Locks serialize history changes across tabs. Strict schemas constrain imported summaries. Android preferences will use DataStore and history will use private internal files with a Keystore-managed encryption key. The extension will use Chrome Storage.

Python will prepare and evaluate models separately. Any accepted ONNX export will travel with an explicit, versioned feature order and preprocessing contract validated in both client runtimes. Rules remain available independently of a model.

Node.js 24 covers the Next.js runtime and development tooling. Android Gradle Plugin, Gradle, JDK and Compose versions will be selected together during Phase 4. No Android toolchain is required for the current web build.
