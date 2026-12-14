# Phase 7 — multilingual rules, guidance and offline updates

The rule engine and Android/extension application versions are 0.7.0. Bundled multilingual rule pack 1.0.0 adds initial Hindi and Gujarati phrase matching to the existing English rules. All three applications use the same versioned resources and indicator IDs. Core detection, guidance and signed-file import work locally without an account, database, server or paid API.

## Try the features

Web:

```sh
pnpm dev
```

Open the message scanner. Try `ओटीपी तुरंत भेजें।` or `ઓટીપી તાત્કાલિક મોકલો.`. Each synthetic example matches the existing OTP-request and urgency indicators, totaling 50/100 with bundled weights. `ओटीपी मत भेजें।` and `ઓટીપી મોકલો નહીં.` are negative controls. These examples test behavior, not detection accuracy.

After a scan, the **Offline guidance assistant** provides a suggested topic and an English/Hindi/Gujarati language selector. The Learn page also has a standalone topic selector. Guidance uses fixed educational content, never an LLM or a remote service. The language preference is local; questions, topic choices and original scan content are not saved by the assistant. The rest of the app interface and original indicator explanations remain primarily English.

In **Privacy → Signed offline rule updates**, choose a signed JSON file. The included `resources/test-vectors/signed-rules.v1.json` is a synthetic demonstration signed by this checkout's local publisher identity. It changes only the HTTP contribution from 5 to 6 and labels results with rule-pack version 1.0.1. Review this demonstration before choosing to import it; it is not a calibrated improvement or a published threat feed. It expires 180 days after creation. Future scans use the imported pack; historical summaries keep their original scores and version metadata.

**Restore bundled rules** returns to pack 1.0.0 and preserves the highest accepted release sequence. Importing the same or an older sequence afterward is rejected. Full application-data deletion also removes that local sequence record.

For production/offline testing:

```sh
pnpm build
pnpm preview
pnpm extension:build
```

The extension's **History & settings** page has signed-file import, restore and guidance-language controls. Load or reload `apps/browser-extension/dist` in Chrome/Edge as described in [the extension guide](BROWSER_EXTENSION.md). It remains a URL scanner; it does not read page content or messages.

The native Android app has signed-rule import/restore in **Settings** and guidance language/topic controls in results and **Learn**. Its document picker reads at most 128 KiB. The app retains no network permission. The new debug APK is built with:

```powershell
.\scripts\android.ps1 :app:assembleDebug --offline
```

The output is `apps/android/app/build/outputs/apk/debug/app-debug.apk`.

## Detection and language boundaries

`resources/fraud-rules/multilingual.v1.json` holds the initial language resources. Unicode letters, combining marks and numbers are tokenized together after NFKC normalization and removal of a small zero-width set. Hindi danda punctuation and ordinary punctuation separate sentences. Existing English matching remains independent.

Credential/payment requests look for bounded target/verb sequences in either word order, supporting common Hindi/Gujarati constructions. A local negation window suppresses some warnings; it cannot understand arbitrary grammar. Recruitment-only rules remain restricted to recruitment context. Indicator IDs are deduplicated across English and regional rules, so a mixed-language repetition contributes once. The original URL rules, score bands and contributions remain the baseline unless a verified pack explicitly changes weights.

Initial coverage includes OTP/password/banking/identity requests, urgency, threats, prizes, investment promises, payments, attachments, remote access, recruitment fees and guaranteed selection. It does not provide language identification, translation, stemming, comprehensive transliteration or regional-model inference. Hindi/Gujarati performance has not been measured on labeled corpora. Native-speaker review, dialect coverage, false-positive evaluation and independent data remain pending. English INR salary patterns and English-only OCR remain limited. Low scores never guarantee safety.

The experimental English SMS model is skipped when Hindi/Gujarati script is present. Local phrase rules remain available and an explicit limitation records why ML was skipped. The URL model and shared numeric preprocessing contract are unchanged; the historical model benchmarks remain historical evidence.

## Guidance content

`resources/translations/guidance.v1.json` contains English, Hindi and Gujarati templates for credentials, payments/investments, recruitment, links/files/remote access, pressure/threats and general unexpected requests. Topic selection uses fixed indicator-ID priorities and the scan type, never a stored copy of the submission. Users can choose another topic on the web and Android. The extension shows the suggested topic after a requested URL scan.

Guidance covers why to pause, independent verification, precautions and reporting. India-specific reporting text refers to 1930 for financial cyber fraud assistance and `cybercrime.gov.in` for complaints, verified against the [Ministry of Home Affairs/PIB description](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2226441&lang=1&reg=1) on December 14, 2026. The app does not make calls, submit complaints, open the reporting site or guarantee recovery. This is educational content, not legal advice or a personalized safety verdict. Translations require independent review before production release.

## Signed update contract and trust

Only manual local-file import is implemented. Public hosting, polling and automatic downloads are not configured. The update contains data only: existing indicator weights and bounded Hindi/Gujarati phrases/targets/verbs/negations. It cannot add arbitrary indicator IDs, change executable algorithms, add regular expressions, alter the English baseline patterns, change limits/risk bands, install code/models or introduce domain blocklists. English algorithm/pattern changes currently require rebuilding the apps.

The outer version 1 envelope has exactly:

```text
format: 1
keyId: bundled publisher-key identifier
payload: canonical padded base64 of the exact UTF-8 release bytes
sha256: lowercase SHA-256 hex digest of those payload bytes
signature: base64 ECDSA P-256/SHA-256 signature, 64-byte IEEE P1363 format
```

The signature covers `UTF8("ScamShield AI offline rules v1\n") || payloadBytes`. The inner release has exactly `format`, `engineVersion`, `sequence`, `issuedAt`, `expiresAt` and `pack`. Pack fields are exactly `version`, `weights` and `languages` (`hi` and `gu`). Pattern objects have a strict phrase or request shape. Types, references and bounds are checked procedurally in both TypeScript and Kotlin before use; shared signed and language fixtures check compatibility.

Limits are 128 KiB per selected/envelope file and 64 KiB per decoded payload. JSON nesting is capped at 16 before parsing, including on Android where excessive recursion could otherwise exhaust the stack. Each language has at most 32 patterns, 12 entries per phrase/target/verb/negation list, 80 UTF-16 units and six tokens per string, and a maximum four-token request gap. Strings allow only letters/marks/numbers, spaces, apostrophes and hyphens. Weights use known IDs and integers 0–100. Multilingual matching has a one-million token-comparison budget and fails explicitly rather than returning a partial low score. Bundled patterns are compiled/cached for reuse.

Imports reject unknown fields/signers, wrong signatures/digests, noncanonical base64, incompatible engine versions, malformed data, future issue dates beyond five minutes, expired releases and validity intervals over 366 days. Sequences are integers 1–1,000,000,000 and must exceed the stored watermark. Pack versions are bounded semantic versions distinct from the bundled version. Signing alone does not establish rule quality; reviewed content and evaluation are still necessary.

Browser verification uses [Web Crypto ECDSA](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/verify). Android uses [SHA256withECDSA](https://developer.android.com/privacy-and-security/cryptography) and converts the portable P1363 signature into the JCA DER representation. No new cryptography dependency was added.

Verified envelopes and the highest sequence/digest are stored together. Web Locks serialize web changes; the extension service-worker queue serializes extension changes; Android uses a repository mutex and `AtomicFile`. Android update-state serialization explicitly retains `active: null`, which is required when bundled rules are restored. Readers verify saved active envelopes again before using them. Corrupt, expired or unavailable updates use bundled rules and report fallback. Failed writes do not confirm activation.

Normal restore preserves rollback protection. Clearing all data, reinstalling, restoring an old whole browser/device profile or a privileged attacker modifying local state can reset/roll back the watermark. A local-only system has no independent online ledger to prevent that. Corrupt metadata blocks further imports until explicit full reset. Changing the system clock can affect validity checks. Saved summaries add only optional `rulePackVersion`, never rule files or original content. New apps accept legacy summary exports; older strict app versions can reject the new optional field.

## Signing key and creating releases

The public trust record is `resources/updates/trusted-keys.v1.json`. The private key is outside this OneDrive/Git workspace at `%LOCALAPPDATA%\ScamShield AI\rule-signing\private.pem`, restricted on this Windows setup to the current account and SYSTEM. It is not bundled, printed or uploaded. Back it up securely outside tracked/synchronized folders. `SCAMSHIELD_RULE_SIGNING_KEY` can select another protected file. Other operating systems default to the user's local data directory. This is a rule-data signing identity; Android APK signing is separate.

The private PEM relies on filesystem access controls and is not passphrase-encrypted. Production key custody and recovery still require review. `resources/schemas/signed-rule-file.v1.schema.json` documents the envelope shape; runtime verifiers additionally enforce all payload and trust checks.

For a new unsigned payload:

```sh
node scripts/rules.mjs example path/to/new-release.json
```

Review/edit the payload: choose a new sequence above all prior releases, a distinct pack version, matching engine version and valid UTC dates. The example command always starts with demonstration sequence 1, so it must be edited for subsequent releases. Then sign to a new file:

```sh
node scripts/rules.mjs sign path/to/new-release.json path/to/new-release.rules.json
```

The signing command refuses to overwrite its output and checks that the private key matches the bundled public trust record. It does not replace importer schema/quality checks. Editing the encoded payload afterward invalidates its signature. A checkout without the private key can run verification/tests with the committed public fixtures but cannot issue updates for this identity.

`node scripts/rules.mjs init` is for an entirely new identity only and refuses existing key/trust files. Key replacement/rotation requires a deliberate reviewed trust-file change and rebuilt apps; no automatic trust-file import is provided. Losing the private key leaves existing applications operational but requires that rotation/rebuild for future updates. Production publisher identity/recovery and store release processes remain Phase 8 work.

## Validation

```sh
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
pnpm build
pnpm test:e2e
pnpm extension:build
pnpm extension:test:e2e
```

```powershell
.\scripts\android.ps1 :engine:test :app:testDebugUnitTest :app:lintDebug :app:assembleDebug --offline
.\scripts\android.ps1 :app:connectedDebugAndroidTest --offline
```

Use the dedicated test emulator, not personal device data. See [progress](PROGRESS.md) for actual final results. Shared language examples are synthetic and excluded from accuracy claims. Broad native accessibility, real phones, older Android/browser versions, human translation review and adversarial/production security review remain pending.
