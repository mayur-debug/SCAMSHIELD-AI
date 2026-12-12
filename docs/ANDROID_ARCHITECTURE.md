# Android MVP

The native application lives in `apps/android`. Open that directory in Android Studio, or use these commands in VS Code's PowerShell terminal. Android is a separate application from the web preview.

## Build and install

Portable setup downloads JDK 21, Gradle 8.13 and the Android SDK into ignored `.toolchains` directories and verifies archive checksums against upstream metadata. Review [Google's SDK terms](https://developer.android.com/studio/terms) before using the license-acceptance switch.

```powershell
.\scripts\setup-android.ps1 -AcceptSdkLicenses
.\scripts\android.ps1 :engine:test :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

The debug APK is `apps/android/app/build/outputs/apk/debug/app-debug.apk`. Transfer it to an Android phone and approve installation from the file source, or connect an authorized USB-debugging device:

```powershell
& .\.toolchains\android-sdk\platform-tools\adb.exe devices
& .\.toolchains\android-sdk\platform-tools\adb.exe install -r apps/android/app/build/outputs/apk/debug/app-debug.apk
```

The installed application runs independently of the computer. It requires Android 8.0 / API 26 or later. Compilation targets API 36 using AGP 8.13.2, Gradle 8.13, Kotlin / Compose compiler 2.3.0 and Compose BOM 2025.12.01. Java bytecode targets 17. Android Studio users should choose JDK 21 and the configured SDK instead of the unrelated global JDK 26 installation.

Optional setup installs the emulator and an API 35 AOSP x86_64 image:

```powershell
.\scripts\setup-android.ps1 -Emulator -AcceptSdkLicenses
.\scripts\start-android-emulator.ps1
# Keep the emulator terminal open. In another PowerShell terminal:
.\scripts\android.ps1 :app:connectedDebugAndroidTest
```

To preview the app, install the debug APK on the running emulator using `& .\.toolchains\android-sdk\platform-tools\adb.exe -s emulator-5554 install -r apps/android/app/build/outputs/apk/debug/app-debug.apk`, then open ScamShield AI from its launcher. The emulator helper creates the dedicated AVD on first use. Hardware virtualization and Windows Hypervisor Platform are required for practical performance. The helper also accepts `-Headless` for command-line testing.

Instrumentation tests create synthetic files in the test device's Downloads provider and delete them afterward. Use a dedicated API 35+ test device. Reports appear under each module's `build/reports` directory. Setup does not enable Windows virtualization features or install Android Studio.

## Modules and state

`engine` is a pure Kotlin library for validation, English rules, canonical indicator ordering and scoring. It uses the same `english.v1.json` specification and accepted/rejected fixtures as TypeScript. Android ICU UTS46 normalizes hostnames. JVM tests supply ICU4J solely as a test dependency. Fixture parity establishes behavior for those cases; the bounded URL parser does not claim complete WHATWG conformance across all ICU versions.

`app` uses Compose Material 3, Navigation Compose, a ViewModel and StateFlow. An application-scoped container shares the engine, file processor and repository. Coroutines handle background work; request generations prevent cancelled extraction from publishing stale results. One repository mutex serializes history changes. Manual dependency injection suffices for this graph. Hilt, a database, background update jobs and fraud-model inference are deferred.

Five destinations provide the dashboard, seven scanner types, history, educational guidance and settings. Analytics derive from saved summaries. Manually shared plain text, PNG/JPEG and PDF content requires review before analysis. Files require an extraction action. Camera permission is requested only when starting QR capture. CameraX closes frames and unbinds use cases on exit. Decoded URLs and UPI metadata remain text. No destination or payment is launched.

Phase 5 adds optional local URL-phishing and English SMS-spam assessments through ONNX Runtime 1.31.1. The models and numeric preprocessing contract are bundled in the APK and verified before loading. Telemetry is disabled. Successful inference adds a separate classification and model version without changing the rule score; errors retain rules-only results. The per-scanner “Add local ML assessment” switch starts off. History can retain hybrid method/version metadata, with no input, extracted text or model signal. See [ML training and limitations](ML_PIPELINE.md).

## Processing boundaries

| Input          | Limit and behavior                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| URL / QR       | 8,192 UTF-16 characters; HTTP(S) URL rules or text rules for other QR payloads                         |
| Text           | 20,000 characters; up to 20 extracted links and 20 recruitment mailboxes                               |
| Email fields   | 320 characters each; practical ASCII mailbox grammar                                                   |
| File           | 5 MiB enforced while reading; `content://` grants only                                                 |
| PNG / JPEG     | Signatures and dimensions checked before decoding; at most 4,096 px per side and 8 million pixels      |
| PDF            | Signature checked; at most 20 pages, 20 links total and 20,000 combined characters                     |
| Processing     | One extraction at a time; 90-second outer limit and 60-second PDF session limit; explicit cancellation |
| History import | 256 KiB, 200 records and strict versioned summary validation                                           |

Bundled ML Kit barcode scanning 17.3.0 and English text recognition 16.0.1 extract content locally without a first-use model download. OCR text requires review. Aggregate OCR confidence is unavailable. No trained fraud classifier is included.

Cancellation immediately relinquishes the scan's UI ownership. ML Kit tasks and blocking content-provider reads can finish asynchronously. A cancelled model task keeps its bitmap until completion, and the next file task waits before allocating another model request. Timeouts are cooperative outside the isolated PDF parser; they are not a hard CPU deadline for native code or an unresponsive external provider.

PDF parsing uses a non-exported isolated service with a separate UID, supplied with a read-only descriptor. It cannot access private app storage. Android 15+ extracts native text and supported links. Older devices and image-only pages use rendered-page English OCR, bounded to a 1,600 px longest edge. Embedded links require API 35. Page acknowledgements bound queued data. Cancellation or timeout terminates the isolated parser; API 29+ sessions use unique service instances. Temporary PDFs are removed in `finally`, and abandoned files with this app's exact temporary prefix are removed on processor initialization. Android manages native decoder allocations; the app cannot enforce a hard per-task heap cap.

## Storage and privacy

History starts disabled and retains up to 200 summaries. Fields are ID, scan type, score, category, indicator IDs, timestamp, engine version and method. Original content, file names and payment metadata are excluded from history and result exports.

DataStore stores consent, retention and theme. An atomic internal file stores summaries encrypted with AES-256-GCM and an Android Keystore key. Retention is 7, 30 or 90 days and runs at startup, mutation and while active. Turning saving off preserves existing summaries until expiry or deletion. Imports use the web-compatible summary format and reject unknown fields. Exports use the document picker.

Clear application data cancels processing, clears current input, deletes the encrypted history and key, resets preferences and removes temporary PDFs. A persisted pending-reset flag completes interrupted resets on the next load. User-owned exports and selected source files remain outside this action.

The manifest removes network permissions and requests camera access without broad storage, SMS or contact permissions. Backups are disabled. System screenshots are prevented while submitted or extracted text is present. Rooted devices, third-party keyboards, selected providers, memory reclamation and previously exported copies remain outside these guarantees.

See [progress](PROGRESS.md) for actual checks and device-validation limits. Release signing, publication, comprehensive accessibility and security evaluation remain later work.
