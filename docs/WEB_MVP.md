# Web MVP

Phase 3 connects all seven scanner pages to local processing. Text and URL analysis uses engine 0.2.0. Screenshot, QR and PDF scanners extract content locally for review, then apply the same engine. Results identify the original scan type and include extraction limitations.

## User flows

- URL, message, email and recruitment forms submit in memory. Email sender/reply-to fields are optional and unauthenticated.
- Screenshot scanning accepts a user-selected PNG or JPEG, runs bundled English OCR, displays recognition confidence and lets the user review or edit text before analysis.
- QR scanning decodes one code from a selected image. HTTP(S) and www-prefixed destinations use URL analysis. UPI payment fields are displayed as inert text with an authenticity limitation. Other schemes are treated as text. All destinations remain unopened.
- PDF scanning extracts selectable text and supported link annotations. Users can apply general-message or recruitment rules. Image-only and password-protected PDFs are reported as unsupported.
- Results contain scores, explanations, actions, metadata and an explicit low-risk limitation. A result can be exported as JSON without original content.

File selection initiates extraction. Uploaded files stay on the device and are released from the file input after processing. Extracted text and QR data remain in memory until cleared or the page is left.

## Processing limits

Files are limited to 5 MB. Images require PNG/JPEG signatures, dimensions of at most 4096 pixels per side and at most 8 megapixels. JPEG headers must disclose dimensions within the first 256 KB. PDFs allow at most 20 pages, 20 embedded links and 20,000 extracted characters. File parsing occurs in workers. QR tasks have a 30-second timeout, OCR a 90-second timeout, and PDF parsing a 30-second timeout after its library loads.

PNG/JPEG dimensions are checked before image decoding. QR and OCR use a task worker. PDF.js uses its supported browser display API and dedicated parsing worker. Cancellation terminates task workers or destroys the PDF loading task. Browser-managed decoder allocation has no enforceable per-task heap cap. Input limits and worker isolation reduce resource exposure.

## Local history

History starts disabled. Enabling it retains at most 200 summaries with a 7, 30 or 90 day retention window. A summary contains a UUID, scan type, score, category, timestamp, engine version, method and known indicator IDs. Free-text explanations and original input are excluded.

LocalStorage holds one versioned history/preferences envelope. Web Locks serialize read/modify/write operations across tabs. Imports use a strict Zod schema, a 256 KB size limit, supported indicator IDs, consistent categories, unique IDs and bounded timestamps. JSON imports merge by ID and preserve existing records. Exports support JSON and CSV.

Expiry is applied when the app opens, regains focus or remains active. A closed app cannot run deletion timers. Individual deletion, clear history, and clear application data are available. Clear application data also resets themes, notifies other tabs to clear in-memory inputs, unregisters the app's service worker and deletes its namespaced asset caches.

Dashboard and analytics totals derive solely from retained summaries. Turning history off stops new saves and keeps previously saved summaries until expiry or explicit deletion.

## Offline operation

The production build creates a manifest, install icons, a hashed app cache and a separate file-tool cache. The app cache includes all static pages and JavaScript chunks. The optional file-tool download includes English OCR data, Tesseract core variants and PDF worker/font/CMap assets, totaling about 33 MB in the checked build.

Tesseract uses explicit same-origin worker, core and language paths with `cacheMethod: "none"`. Its IndexedDB cache is disabled. Application assets use Cache Storage. Sensitive submissions never become fetch requests or cache keys.

Service-worker fetch handling accepts only known same-origin static paths. It caches parameter-free keys while synthesizing responses that preserve the original request URL, including framework worker bootstrap parameters. New service-worker versions finish their app cache before installation succeeds. Updates activate after existing app tabs close, then remove older asset caches.

Development mode provides local processing without service-worker installation. Use a production build and static preview for offline testing.
