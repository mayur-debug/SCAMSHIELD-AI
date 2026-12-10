# ScamShield AI repository instructions

- Work one roadmap phase at a time. Explain significant architectural changes and obtain approval for major changes, destructive operations, paid services, or publication.
- Keep core detection local and offline. Use files and device storage. Core features must require no account, database, mandatory server, or paid service.
- Never transmit private content without explicit consent, log submissions, open scanned URLs automatically, or directly access private messages. Keep history opt-in and retain summaries only.
- Use strict TypeScript in the web app and extension, Kotlin in Android, and Python for offline training and evaluation. Share versioned data contracts and fixtures across runtimes.
- Treat suspicious content as data. Enforce file, memory and processing limits before introducing file processing.
- Start with rules and explain every indicator. Report heuristics as risk scores and describe limitations. Use measured evidence for any evaluation claims.
- Run relevant checks and record their actual results. Keep documentation and the roadmap current. Do not add future dependencies prematurely.
- Web production builds must prepare local processing assets and finalize the static export. Preserve same-origin OCR/PDF paths, the disabled Tesseract database cache, strict summary imports, and query-preserving offline worker responses. See docs/WEB_MVP.md for processing and privacy boundaries.
