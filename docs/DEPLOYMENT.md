# Deployment

The Phase 6 extension is a separate local build: `pnpm extension:build` writes `apps/browser-extension/dist`. Load that folder through Chrome/Edge's **Load unpacked** developer-mode action. It stays available after VS Code closes and needs no preview server. Rebuild and reload after edits. No store submission or publication is performed. See [the extension guide](BROWSER_EXTENSION.md).

Native APK build and USB installation commands are in [the Android guide](ANDROID_ARCHITECTURE.md). The debug APK is for local testing. Release signing credentials, store preparation and publication are separate tasks; no signing secret is committed.

Phase 5 builds also prepare same-origin ONNX runtime files and the evaluated model bundle. The shared models and attribution are copied from `resources/models`. Publish those generated public files with the full static export. Optional “Prepare ML assets offline” caches them separately from OCR/PDF tools. The build still prepares local processing assets and runs static finalization; no model server is introduced. Training and model provenance are documented in [the ML guide](ML_PIPELINE.md).

Use Node.js 24 and pnpm 11.25.0. Run these commands at the workspace root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

The preview serves `apps/web/out` at `http://127.0.0.1:4173`. It is a development validation utility. Deployment uses only the contents of `apps/web/out` on a compatible static host.

The build copies OCR/PDF assets from pinned npm packages into an ignored generated vendor directory, statically exports all routes, adds hashes for inline Next.js hydration scripts to each page's CSP, and generates the service worker with versioned caches. Next 16.5.1 emits nested segment files while its client requests flattened names. The finalizer materializes matching static aliases so hosts can serve prefetch requests directly.

Publish the complete output, including vendor files, route data, icons, manifest and `sw.js`. Serve it over HTTPS. Directory routes such as `dashboard/index.html` must resolve at `/dashboard/`. The included Cloudflare-style `_headers` file configures MIME sniffing protection, referrer restrictions, permission restrictions and framing protection where supported. GitHub Pages does not apply that headers file. Per-page CSP meta tags remain in the exported HTML.

The exported `.nojekyll` marker allows GitHub Pages to serve directories such as `_next`.

Keep `sw.js` revalidation enabled. The service worker downloads the new app cache before installing and waits for existing app tabs to close before activation. File-tool assets are optional and require preparation for the active build. Cache storage is subject to browser eviction.

## Hosting under a project prefix

Set `SCAMSHIELD_BASE_PATH` to a leading-slash prefix with no trailing slash before building. For example, in PowerShell use `$env:SCAMSHIELD_BASE_PATH = '/ScamShield-AI'`. Keep the same variable set while running `pnpm preview` to test that build. Clear it before rebuilding for a domain root.

The prefix is applied to asset URLs, manifest scope and service-worker scope. Browser test results recorded in PROGRESS.md describe the tested configuration.

## Licensing

Tesseract's optional sponsorship postinstall script is disabled through pnpm's `allowBuilds` setting. Its distributed worker is already built. Required processing assets are copied locally along with available upstream license files. Package versions and integrity hashes are recorded in the lockfile.
