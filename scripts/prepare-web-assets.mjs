import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { mkdir, readdir, copyFile, cp } from "node:fs/promises";
const root = resolve(import.meta.dirname, "..");
const requireWeb = createRequire(join(root, "apps/web/package.json"));
const vendor = join(root, "apps/web/public/vendor");
async function copy(source, target) {
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
}
const tess = dirname(requireWeb.resolve("tesseract.js/package.json"));
const requireTess = createRequire(join(tess, "package.json"));
const core = dirname(requireTess.resolve("tesseract.js-core/package.json"));
const eng = dirname(requireWeb.resolve("@tesseract.js-data/eng/package.json"));
const pdf = dirname(requireWeb.resolve("pdfjs-dist/package.json"));
const ort = dirname(requireWeb.resolve("onnxruntime-web"));
for (const file of [
  "ort.wasm.min.mjs",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.wasm",
])
  await copy(join(ort, file), join(vendor, "onnx", file));
await copy(
  join(root, "resources/licenses/onnxruntime-MIT.txt"),
  join(vendor, "onnx/LICENSE"),
);
await cp(join(root, "resources/models"), join(root, "apps/web/public/models"), {
  recursive: true,
});
await copy(join(tess, "dist/worker.min.js"), join(vendor, "ocr/worker.min.js"));
await copy(
  join(tess, "dist/worker.min.js.LICENSE.txt"),
  join(vendor, "ocr/worker.min.js.LICENSE.txt"),
);
await copy(join(tess, "LICENSE.md"), join(vendor, "ocr/LICENSE_TESSERACT"));
await copy(join(core, "LICENSE"), join(vendor, "ocr/LICENSE_CORE"));
for (const file of await readdir(core)) {
  if (/^tesseract-core(?:-simd|-relaxedsimd)?-lstm\.wasm(?:\.js)?$/u.test(file))
    await copy(join(core, file), join(vendor, "ocr/core", file));
}
await copy(
  join(eng, "4.0.0/eng.traineddata.gz"),
  join(vendor, "ocr/lang/eng.traineddata.gz"),
);
await copy(
  join(eng, "package.json"),
  join(vendor, "ocr/lang/NOTICE_PACKAGE.json"),
);
await copy(
  join(pdf, "build/pdf.worker.min.mjs"),
  join(vendor, "pdf/pdf.worker.min.mjs"),
);
await copy(join(pdf, "LICENSE"), join(vendor, "pdf/LICENSE"));
for (const directory of ["cmaps", "standard_fonts"])
  await cp(join(pdf, directory), join(vendor, "pdf", directory), {
    recursive: true,
  });
console.log("Prepared local OCR, PDF and ONNX assets.");
