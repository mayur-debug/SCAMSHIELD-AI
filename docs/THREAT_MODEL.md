# Threat model

The web app accepts only user-selected inputs. The shared engine uses bounded text processing and returns fixed explanations. Heavy file parsing uses workers with cancellation and size limits. The browser remains responsible for isolating native decoders and managing memory.

| Threat                                  | Current control and remaining work                                                                                                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Malicious URLs and QR payloads          | Parse as inert data and display destinations and payment metadata as text. Analysis leaves links unopened and payments uninitiated.                                                                                                |
| Malformed PDFs and excessive resources  | Validate signatures and sizes, cap images/pages/text/links, time out worker processing and provide cancellation. Browser decoder heaps lack a per-task hard cap. Broader adversarial file testing remains Phase 8 work.            |
| Cross-site scripting                    | React text rendering, strict imported summary fields and a per-page CSP with hashed framework scripts. No submitted HTML is executed.                                                                                              |
| Sensitive local data                    | History defaults off and retains only bounded summaries. Imports reject free-text fields. Web Locks serialize writes. Deletion, retention and cross-tab clearing are provided. Browser-profile access can reveal summary metadata. |
| Compromised app assets and dependencies | Pin package versions in the lockfile, bundle same-origin assets, retain upstream notices and audit production dependencies. CSP restricts script sources.                                                                          |
| Compromised rule updates and models     | Bundled resources are the current source of truth. Future downloaded updates require signatures, integrity checks, schema validation and rollback.                                                                                 |
| Offline cache poisoning                 | Cache only allowlisted app assets with parameter-free keys and versioned cache names. Preserve request URL semantics when returning worker responses.                                                                              |
| Publishing configuration                | Serve static output over HTTPS. Apply available host headers for framing, referrer and MIME protection. GitHub Pages and Cloudflare support different header controls.                                                             |

Testing and known limitations are recorded in TESTING.md, PROGRESS.md and LIMITATIONS.md. A complete production security review remains Phase 8 work.
