# Current limitations

The Phase 6 browser extension supports manual HTTP(S)/domain URL checks with English heuristics only. It does not scan page content, private messages or navigation automatically, block browsing, verify reputation, expand redirects or run the optional ONNX models. Warnings appear in its popup after a requested scan. Browser-protected pages and local files are unsupported. Local summaries are not encrypted by the app, and expiry runs only during use. Tests use bundled Chromium; native toolbar-bubble appearance, independently installed Chrome/Edge releases, older versions, Firefox/Safari, store review and publication remain unverified. See [the extension guide](BROWSER_EXTENSION.md).

The Phase 3 web MVP uses English heuristic detection. The scores have no statistical calibration or measured fraud-detection accuracy. Low-risk results do not guarantee safety. High scores describe warning signals and cannot establish fraud.

Phrase and request matching can misread quotations, safety advice, indirect requests and complex negation. Obfuscation, unsupported languages and unseen wording can evade rules. Text link extraction covers explicit HTTP(S) and www-prefixed links. The small brand list and ASCII substitutions can miss impersonation or flag legitimate services.

Email fields are user-supplied. Full headers, sender authentication, live domain ownership, reputation and redirects are outside current checks. Recruitment rules cannot authenticate employers, and the INR salary thresholds can match legitimate offers.

File processing supports user-selected PNG/JPEG images and selectable-text PDFs within the documented limits. QR scanning reads one image code. Native Android adds CameraX scanning and English OCR for image-only PDFs. OCR confidence describes text recognition and requires human review. Image-only PDFs, password-protected PDFs and unsupported encodings are reported as unreadable or unsupported. Browser-managed decoder allocations have no hard per-task heap cap.

Offline access requires the production app cache to finish while connected. File tools need a separate preparation download of about 33 MB. Browser eviction can remove caches. Web Locks support is required for saving history. LocalStorage is accessible within the browser profile, and retention deletion runs only while the app is active or opening.

Browser verification currently covers desktop Microsoft Edge and its narrow viewport, with automated axe checks on selected flows. Additional browser engines, actual mobile devices, operating-system PWA installation, full manual accessibility review and adversarial file evaluation remain unverified.

Android API 26–34 uses PDF page OCR and cannot extract embedded links. Physical camera behavior, older Android devices, full manual accessibility and adversarial file testing require further validation.

Optional URL and SMS models have measured historical, single-source, grouped test results. These are not real-world fraud-accuracy estimates. SMS spam/ham labels cannot establish fraud. Domain/template grouping reduces some leakage but does not remove corpus artifacts or all paraphrase overlap. Independent/temporal evaluation, calibration, physical-device performance and provenance-cleared recruitment data remain pending. Models add a separate classification and do not change rule scores. The browser extension, multilingual detection, signed updates and a conversational offline assistant remain later phases.
