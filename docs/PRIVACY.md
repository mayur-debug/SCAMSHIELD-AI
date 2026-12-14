# Privacy

Phase 7 guidance is fixed local content in English/Hindi/Gujarati. Only the language preference is saved; topic choices and submissions are not retained by the assistant. Signed-rule files are selected manually, validated locally and saved as public rule data with a release-sequence record; no updater downloads, uploads or polls. Summaries add only optional `rulePackVersion`. Full clear/reset removes guidance preferences and update metadata, while restoring bundled rules retains rollback protection. The private rule-signing key remains outside this workspace and is never included in applications. See [signed-update boundaries](ADVANCED_FEATURES.md).

The Phase 6 extension scans manually supplied or explicitly reviewed current-tab URLs with local rules. It requests only `activeTab` and `storage`, has no content scripts or host permissions, and makes no outbound connections. URLs stay in popup memory and never enter extension messages, saved history or exports. Independent default-off history and preferences use trusted-context `chrome.storage.local`, without sync or application encryption. Disabling history deletes summaries; retention runs on use, and clear/reset/export/import controls are available. See [extension privacy and limits](BROWSER_EXTENSION.md).

The following sections describe the web app. Native Android has the same default-off summary policy and adds Keystore encryption, disabled backups and an application manifest without network permissions. It accepts manually shared content and document-picker grants, and requests camera permission only for QR capture. Original inputs remain in memory; temporary PDFs are deleted after processing. See [Android storage and processing boundaries](ANDROID_ARCHITECTURE.md).

All seven scanners process user-selected content locally. The app has no account, telemetry, third-party fonts or content-submission endpoint. Public application assets load from the hosting origin.

Optional local URL/SMS models receive bounded numeric features in a dedicated browser worker. Original content is not included in model or runtime download requests. ML assets have a separate preparation action and versioned cache, adding about 15 MB. Hybrid exports include classifier metadata; history retains only the method and model version, with no original content or model signals. Android bundles the same models, retains no network permission and explicitly disables ONNX telemetry. Development training uses public, attributed datasets and never collects application scans. See [ML boundaries](ML_PIPELINE.md).

Submitted text, email fields, decoded QR content and extracted document text remain in browser memory until cleared or navigation releases the page. Selected files are released from the input after extraction. Worker resources are terminated or destroyed after processing. Exported analysis results contain fixed descriptions and metadata.

History is disabled by default. Opt-in history stores up to 200 minimal summaries with configurable retention. LocalStorage contains the theme preference and a versioned history/preferences envelope. Summaries exclude original input, file names, extracted content, free-form explanations and payee information. Summary metadata can still reveal scan topics and activity times to people or extensions with access to the browser profile.

Retention is applied at startup, on focus and while the app is active. Individual scans and complete history can be deleted. JSON imports are strictly validated. JSON and CSV exports contain permitted summary fields only.

Clear application data deletes app preferences and summaries, resets the theme, clears current inputs across open app tabs, removes namespaced Cache Storage entries and unregisters this app's service worker. Browser-managed memory reclamation and copies previously exported by the user are outside this action.

Offline caches contain public app code, pages and optional processing assets. Tesseract's IndexedDB cache is disabled. File-tool preparation downloads about 33 MB of public assets from the app's own origin. No suspicious destination is opened and no payment is initiated during analysis.
