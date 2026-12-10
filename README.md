# ScamShield AI

**Detect Scams. Protect Privacy. Stay Secure.**

The Phase 3 web MVP checks URLs, messages, emails, recruitment offers, selected screenshots, QR images and selectable-text PDFs locally. It provides explainable heuristic results, optional summary history, personal analytics, privacy controls and offline caching. Detection currently uses English rules.

## Run locally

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
