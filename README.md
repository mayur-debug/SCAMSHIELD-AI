# ScamShield AI

**Detect Scams. Protect Privacy. Stay Secure.**

The web MVP checks URLs, messages, emails, recruitment offers, selected screenshots, QR images and selectable-text PDFs locally. The native Android MVP adds CameraX QR scanning, bundled English OCR, isolated PDF processing and share-to-app input. Both provide explainable heuristic results, optional summary history, personal analytics and privacy controls. English rules remain the baseline. Optional URL-phishing and SMS-spam models add separate local assessments using ONNX; their signals do not change the rule score or establish authenticity.

## Run locally

Phase 7 adds initial Hindi/Gujarati phrase detection, an English/Hindi/Gujarati offline guidance assistant and manual signed-rule imports across web, Android and the extension. These are uncalibrated rule baselines; regional accuracy and translation review are pending. See [advanced features and signing](docs/ADVANCED_FEATURES.md).

The Manifest V3 browser extension adds manual/current-tab URL checks with shared offline rules, configurable popup warnings and opt-in summary history. It requests only `activeTab` and `storage`. Build with `pnpm extension:build`, then load `apps/browser-extension/dist` as an unpacked extension in Chrome or Edge. See [the extension guide](docs/BROWSER_EXTENSION.md) for installation and testing.

Use Node.js 24 and pnpm 11.25.0. If pnpm is unavailable, use `npm install --global pnpm@11.25.0`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the local app](http://localhost:3000).

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm build
pnpm test:e2e
```

The build writes static output to `apps/web/out`. Run `pnpm preview` and open [the production preview](http://127.0.0.1:4173) to test offline behavior. In Privacy settings, prepare the file tools once while online for offline OCR/PDF processing. The browser tests use an installed Microsoft Edge browser in an isolated profile. See [deployment](docs/DEPLOYMENT.md) for hosting details.

## Project guides

- [Architecture](docs/ARCHITECTURE.md)
- [Android setup, APK and architecture](docs/ANDROID_ARCHITECTURE.md)
- [Browser extension setup and privacy](docs/BROWSER_EXTENSION.md)
- [Multilingual guidance and signed offline updates](docs/ADVANCED_FEATURES.md)
- [Offline ML training, evaluation and inference](docs/ML_PIPELINE.md)
- [Datasets and provenance](docs/DATASETS.md)
- [Roadmap and current status](docs/ROADMAP.md)
- [Progress and verification](docs/PROGRESS.md)
- [Fraud engine API and algorithms](docs/FRAUD_ENGINE.md)
- [Web MVP behavior and processing limits](docs/WEB_MVP.md)
- [Testing](docs/TESTING.md)
- [Current limitations](docs/LIMITATIONS.md)
- [Privacy](docs/PRIVACY.md)
- [Threat model](docs/THREAT_MODEL.md)
- [Contributing](CONTRIBUTING.md)
- [Reporting a security issue](SECURITY.md)
