# Browser extension — Phase 6

Phase 7 updates the extension to 0.7.0/engine 0.7.0 with manual signed-rule import/restore and three-language offline guidance. Permissions remain `activeTab` and `storage`. It still scans URLs only. The Phase 6 description below is the earlier checkpoint; see [current advanced features](ADVANCED_FEATURES.md) for active rule-pack provenance, key management and update limits.

The Manifest V3 extension lives in `apps/browser-extension`. Version 0.6.0 runs the shared TypeScript URL rules (engine 0.2.0) entirely offline. It needs no web preview server, account or API key. The optional Phase 5 ONNX models and document scanners remain in the web/Android apps.

## Build and open it whenever you want

From the repository root in the VS Code terminal:

```sh
pnpm install --frozen-lockfile
pnpm extension:build
```

1. In Chrome, open `chrome://extensions`. In Edge, open `edge://extensions`.
2. Turn on **Developer mode** and choose **Load unpacked**.
3. Select this repository's `apps/browser-extension/dist` folder, containing `manifest.json`.
4. Pin **ScamShield AI** to the toolbar. Click its icon whenever you want to scan a link.

Paste a URL and choose **Analyze URL**. For the current webpage, click the toolbar icon, choose **Use current tab URL**, review the address, then choose **Analyze URL**. Reading and scanning are separate actions. No destination is opened. Browser settings, local files, `about:` pages and other non-HTTP(S) schemes are unsupported. Manual bare domains are accepted with HTTPS assumed for parsing.

Results show a heuristic score, matched indicators with contributions, recommended actions and limitations. An extra warning appears at high risk (51+) by default. **History & settings** changes that threshold or disables the warning. Scores and explanations remain visible. Low risk does not guarantee safety; ownership, redirects, reputation and authenticity are unverified.

The extension stays installed after VS Code closes. Rebuild after edits, then click **Reload** on the browser's extension management page. `pnpm extension:dev` watches TypeScript only; rerun the build for HTML, CSS, icons or manifest changes. Close and reopen the popup after reloading.

## Privacy and storage

Only two permissions are requested:

| Permission  | Purpose                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | Temporary active-address access after a toolbar action. No broad `tabs` or host permissions. The address is read only when its button is pressed. |
| `storage`   | Local preferences and optional summary history. No Chrome Sync storage.                                                                           |

There are no content scripts, automatic navigation listeners, page overlays, browsing-history access, remote requests, telemetry, external-message handlers or scanned-destination links. A restrictive CSP disables outbound connections and remote/inline scripts. Scripts, styles, the reused app icon and rules ship locally.

Original URLs and results live in popup memory. Successful scans clear the input; closing the popup releases its page. There is no persistent draft or raw-input export. Invalid inputs remain visible for correction until cleared or the popup closes. Browser/OS memory management, browser history for pages visited independently, and previously exported files are outside deletion controls.

History starts **off**. Enabling it explicitly allows summaries containing only UUID, scan type, integer score, category, known indicator IDs, timestamp, engine version and method, with model version for imported hybrid summaries. URLs, page titles, matched snippets, file names, free text, classifier signals and explanations are rejected. The version 1 format matches web and Android summary exports. Imported hybrid records describe those apps' results and do not enable extension ML.

History has a 200-record cap and 7/30/90-day retention, default 30 days. Expiry is persisted when using the extension; there is no browser-closed scheduler. Imports are bounded to 256 KiB before reading and validated again in the worker. Existing IDs win merges, expired records are discarded, and duplicate IDs within a file or timestamps more than five minutes ahead are rejected. JSON/CSV exports contain summaries only. Individual deletion, clear history and reset are available. Disabling history deletes existing summaries after confirmation.

`chrome.storage.local` is browser-profile storage without application encryption or cloud sync. People or software with profile access can read summary metadata. History is independent of the web app and Android. Reset replaces the sole versioned envelope with defaults and no summaries; uninstall removes extension local storage.

## Implementation and verification

Permission references: Chrome's [temporary activeTab grant](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) and [storage/access levels](https://developer.chrome.com/docs/extensions/reference/api/storage). Browser tests follow [Playwright's extension setup](https://playwright.dev/docs/chrome-extensions).

esbuild bundles strict TypeScript into popup, options and module service-worker entry points. DOM rendering uses fixed elements and `textContent`. The popup checks at most 8,192 URL characters with the unchanged engine and portable fixtures. No ML, inference, OCR or PDF dependency is bundled.

A service worker owns the serialized storage repository. Reads, preference patches, imports, saves, deletes and expiry share a queue. It reads durable storage afresh and confirms changes only after successful writes. Consent is rechecked atomically during saves. Requests are strictly validated and accepted only from this extension's exact popup/options URLs; local storage is restricted to trusted extension contexts. Raw scanned URLs never enter messaging or persistence.

Schema validation uses Zod with code generation and eval probing explicitly disabled (`jitless: true`). The offline scan browser check also asserts that no CSP violation event occurred.

Worker suspension does not lose preferences or summaries. Storage failures leave detection available and report unsuccessful saves. Corrupt storage fails closed; **Reset local data** restores it. No scan or submitted value is logged.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm extension:build
pnpm exec playwright install chromium --no-shell
pnpm extension:test:e2e
```

Tests use Playwright's bundled Chromium and fresh persistent profiles, independent of personal data. Installed Chrome/Edge restrict command-line side loading. The test-only unsafe-extension-debugging flag enables Chrome's DevTools toolbar-action API; it is absent from the shipped manifest/build. Headless Chromium's action API supplies the real `activeTab` grant; the same popup is opened as a test page to inspect its UI. Native toolbar-bubble appearance still needs a manual check. See [progress](PROGRESS.md) for actual results and remaining coverage.

Signed rule updates belong to Phase 7. Store publication, additional browsers and production review belong to Phase 8. No extension has been published or installed into a personal browser by this build.

Browser close/relaunch persistence is tested. Natural idle-worker suspension has not been independently verified.
