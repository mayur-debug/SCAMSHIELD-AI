import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, relative, resolve } from "node:path";
const root = resolve(import.meta.dirname, "../apps/web/out");
const base = process.env.SCAMSHIELD_BASE_PATH ?? "";
const port = Number(process.env.PORT ?? 4173);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".gz": "application/gzip",
  ".txt": "text/plain",
  ".bcmap": "application/octet-stream",
};
createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    const path = decodeURIComponent(url.pathname);
    if (base && path !== base && !path.startsWith(base + "/"))
      throw new Error("Outside base path");
    let file = resolve(root, "." + path.slice(base.length));
    if (relative(root, file).startsWith(".."))
      throw new Error("Outside static output");
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    response.setHeader(
      "Content-Type",
      types[extname(file)] ?? "application/octet-stream",
    );
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Frame-Options", "DENY");
    response.end(await readFile(file));
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("Page not found");
  }
}).listen(port, "127.0.0.1", () =>
  console.log("Static preview http://127.0.0.1:" + port + base + "/"),
);
