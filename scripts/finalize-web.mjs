import { createHash } from "node:crypto";
import { readdir, readFile, writeFile, stat, copyFile } from "node:fs/promises";
import { join, resolve, relative } from "node:path";
const root = resolve(import.meta.dirname, "..");
const out = join(root, "apps/web/out");
const base = process.env.SCAMSHIELD_BASE_PATH ?? "";
async function walk(directory) {
  const paths = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) paths.push(...(await walk(file)));
    else paths.push(file);
  }
  return paths;
}
// Next 16.5.1 exports nested segment files while its router requests flattened
// names. Materialize those exact static aliases so ordinary static hosts can serve them.
for (const file of await walk(out)) {
  const path = relative(out, file).replaceAll("\\", "/");
  const marker = path.indexOf("/__next.");
  if (marker >= 0 && path.endsWith(".txt")) {
    const prefix = path.slice(0, marker + 1);
    const suffix = path.slice(marker + 1);
    if (suffix.includes("/"))
      await copyFile(file, join(out, prefix + suffix.replaceAll("/", ".")));
  }
}
const files = await walk(out);
const core = [];
const tools = [];
const models = [];
let toolBytes = 0;
let modelBytes = 0;
const hash = createHash("sha256");
for (const file of files) {
  const path = relative(out, file).replaceAll("\\", "/");
  if (path.endsWith(".map")) continue;
  if (path.endsWith(".html")) {
    let html = await readFile(file, "utf8");
    const hashes = [
      ...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/giu),
    ]
      .filter((match) => !/\bsrc\s*=/iu.test(match[1] ?? ""))
      .map(
        (match) =>
          "'sha256-" +
          createHash("sha256")
            .update(match[2] ?? "")
            .digest("base64") +
          "'",
      );
    const policy =
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' " +
      [...new Set(hashes)].join(" ") +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";
    html = html.replace(
      "<head>",
      '<head><meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '">',
    );
    await writeFile(file, html);
  }
  const data = await readFile(file);
  hash.update(path).update(data);
  let url = base + "/" + path;
  if (path === "index.html") url = base + "/";
  else if (path.endsWith("/index.html"))
    url = base + "/" + path.slice(0, -"index.html".length);
  if (path.startsWith("vendor/onnx/") || path.startsWith("models/")) {
    models.push(url);
    modelBytes += (await stat(file)).size;
  } else if (path.startsWith("vendor/")) {
    tools.push(url);
    toolBytes += (await stat(file)).size;
  } else if (path !== "_headers" && path !== ".nojekyll") core.push(url);
}
const template = await readFile(
  join(root, "scripts/service-worker.template.js"),
  "utf8",
);
hash.update(template);
const version = hash.digest("hex").slice(0, 16);
const cachePrefix = "scamshield-" + encodeURIComponent(base || "/") + "-";
await writeFile(
  join(out, "sw.js"),
  template.replace(
    "/* BUILD_CONFIG */",
    "const CONFIG = " +
      JSON.stringify({
        version,
        cachePrefix,
        core,
        tools,
        toolBytes,
        models,
        modelBytes,
      }) +
      ";",
  ),
);
console.log(
  "Prepared offline app cache and " +
    (toolBytes / 1048576).toFixed(1) +
    " MB of optional local file tools.",
);
