import { build, context } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(root, "dist");
await mkdir(dist, { recursive: true });
for (const name of [
  "manifest.json",
  "popup.html",
  "options.html",
  "styles.css",
])
  await copyFile(path.join(root, name), path.join(dist, name));
await copyFile(
  path.join(root, "../web/public/icons/icon-192.png"),
  path.join(dist, "icon.png"),
);
const options = {
  absWorkingDir: root,
  entryPoints: ["src/background.ts", "src/popup.ts", "src/options.ts"],
  outdir: dist,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome114",
  minify: true,
  legalComments: "eof",
  logLevel: "info",
};
if (process.argv.includes("--watch")) {
  const watcher = await context(options);
  await watcher.watch();
  console.log(
    "Watching TypeScript. Rebuild after HTML/CSS/manifest edits; reload the unpacked extension after changes.",
  );
} else await build(options);
