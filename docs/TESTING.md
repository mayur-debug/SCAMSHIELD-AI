# Testing

Phase 7 adds 30 shared Hindi/Gujarati synthetic cases, fixed-guidance checks, portable P1363 signature fixtures, untrusted/malformed/expired/tampered update tests and rollback-state tests. Browser suites exercise offline guidance, manual rule imports, score/provenance changes, strict size limits, restore/replay protection and clear-all behavior. Android tests verify JCA signature conversion, durable imports across repository reconstruction, regional rule parity and a Hindi Compose guidance flow on the offline API 35 emulator. A restore-state serialization failure found by device testing was corrected. See [advanced-feature commands](ADVANCED_FEATURES.md) and [actual results](PROGRESS.md). These fixtures provide no accuracy estimate or human translation certification.

Phase 6 adds URL-fixture, extension message/storage/consent and strict import unit tests to `pnpm test`. Run `pnpm extension:build`, install isolated Chromium with `pnpm exec playwright install chromium --no-shell`, then run `pnpm extension:test:e2e`. The dedicated configuration uses fresh extension profiles and no web server. Scenarios cover offline scanning, no outbound requests, permissions and real toolbar `activeTab` grants, summary privacy, imports/exports/deletion, concurrent settings, expiry, corruption, worker restart, simulated storage-write failure and automated accessibility/layout checks. Headless tests inspect the popup as an extension page; native toolbar-bubble appearance remains a manual check. See [the extension guide](BROWSER_EXTENSION.md) and [actual results](PROGRESS.md).

Phase 5 adds `.\ai\.venv\Scripts\python.exe -m pytest ai/tests -q`, Ruff checks, `node scripts/check-models.mjs`, Kotlin feature fixtures and Android ONNX parity/UI tests. Browser scenarios cover optional offline models, corrupt-asset fallback, cancellation, hybrid-summary privacy and clearing the ML cache. The Python pipeline evaluates grouped held-out data; synthetic portability cases are excluded from accuracy claims. See [the ML pipeline](ML_PIPELINE.md) and [progress](PROGRESS.md) for actual results.

Android checks use `.\scripts\android.ps1 :engine:test :app:testDebugUnitTest :app:lintDebug :app:assembleDebug`. Kotlin tests consume the same versioned accepted/rejected vectors as TypeScript and verify summary import, retention and content exclusion. Instrumentation tests cover the Android ICU adapter, manifest permissions, Keystore storage, bundled OCR/QR, isolated PDFs and Compose scan/history flows. Run `.\scripts\android.ps1 :app:connectedDebugAndroidTest` with a dedicated API 35+ device running. See [Android setup](ANDROID_ARCHITECTURE.md) and [actual results](PROGRESS.md).

Run checks from the workspace root using the pinned pnpm version.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm build
pnpm test:e2e
```

The type check includes the result contract, engine, web app, extension and browser test sources. Generated static output, extension bundles and vendor assets are excluded from source checking.

Vitest covers the summary contract, shared engine fixtures, rule configuration, malformed inputs, score boundaries, bounded file policies, inert QR payloads, strict history imports, retention and summary privacy. Accepted and rejected engine cases remain in `resources/test-vectors/analysis.v1.json`. Their expected outputs are maintained independently of the implementation.

Playwright starts the static preview server and runs against the production export. Its default project uses an installed Microsoft Edge browser in a fresh test profile. Install Edge or adapt the channel setting to an installed compatible test browser before running elsewhere. Test state is isolated from personal browser profiles.

Browser scenarios cover all text scanners, history consent and import/export/deletion, analytics, actual local QR/PDF/OCR extraction, unsupported files, cached offline routes and file tools, application-data deletion, cross-tab writes, startup expiry, cancellation, storage failure, keyboard navigation, mobile overflow and automated axe checks. The OCR test also verifies that no IndexedDB database was created. Synthetic input and generated images/PDFs are used throughout.

Build before browser testing whenever application or asset generation changes. Test traces are retained only on failure and are ignored by Git. Screenshots and automated accessibility results provide bounded evidence for the tested pages and browser. Additional browsers, physical devices, broader manual accessibility testing and model evaluation remain later work.
