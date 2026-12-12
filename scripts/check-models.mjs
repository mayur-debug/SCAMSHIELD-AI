import { createRequire } from "node:module";
import { readFile, stat, access, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
const root = resolve(import.meta.dirname, "..");
const requireWeb = createRequire(join(root, "apps/web/package.json"));
const ort = requireWeb("onnxruntime-web/wasm");
ort.env.wasm.numThreads = 1;
ort.env.logLevel = "fatal";
ort.env.wasm.wasmPaths = pathToFileURL(
  dirname(requireWeb.resolve("onnxruntime-web")) + "/",
).href;
const folder = resolve(root, process.argv[2] ?? "resources/models");
const manifest = JSON.parse(
  await readFile(join(folder, "manifest.json"), "utf8"),
);
let fixturePath = join(folder, "ml.v1.json");
try {
  await access(fixturePath);
} catch {
  fixturePath = join(root, "resources/test-vectors/ml.v1.json");
}
const fixtures = JSON.parse(await readFile(fixturePath, "utf8"));
const measurements = [];
for (const model of manifest.models) {
  if (
    !["url-phishing", "sms-spam"].includes(model.task) ||
    model.file !== model.task + ".onnx" ||
    model.bytes > 2097152
  )
    throw new Error("Invalid model manifest.");
  const modelPath = join(folder, model.file);
  if ((await stat(modelPath)).size !== model.bytes)
    throw new Error("Invalid model size.");
  const payload = await readFile(modelPath);
  if (createHash("sha256").update(payload).digest("hex") !== model.sha256)
    throw new Error("Model checksum failed.");
  const rssBefore = process.memoryUsage().rss;
  const start = performance.now();
  const session = await ort.InferenceSession.create(new Uint8Array(payload), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  const loadMs = performance.now() - start;
  const rssAfter = process.memoryUsage().rss;
  const latencies = [];
  for (const fixture of fixtures.vectors.filter(
    (item) => item.task === model.task,
  )) {
    const values = new Float32Array(model.inputSize);
    fixture.nonzeroFeatures.forEach(([index, value]) => {
      values[index] = value;
    });
    const tensor = new ort.Tensor("float32", values, [1, model.inputSize]);
    const begin = performance.now();
    const result = await session.run({ [model.inputName]: tensor });
    latencies.push(performance.now() - begin);
    const signal = result[model.outputName]?.data[1];
    if (
      typeof signal !== "number" ||
      Math.abs(signal - fixture.signal) > fixtures.signalTolerance ||
      signal >= model.threshold !== fixture.positive
    )
      throw new Error("WASM model parity failed for " + fixture.id);
    tensor.dispose();
    Object.values(result).forEach((output) => output.dispose());
  }
  console.log(
    model.task,
    "WASM parity passed; cold load ms",
    loadMs.toFixed(2),
    "fixture inference mean ms",
    (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(3),
  );
  const sample = fixtures.vectors.find((item) => item.task === model.task);
  const values = new Float32Array(model.inputSize);
  sample.nonzeroFeatures.forEach(([index, value]) => {
    values[index] = value;
  });
  const tensor = new ort.Tensor("float32", values, [1, model.inputSize]);
  const timings = [];
  for (let iteration = 0; iteration < 55; iteration++) {
    const begin = performance.now();
    const result = await session.run({ [model.inputName]: tensor });
    if (iteration >= 5) timings.push(performance.now() - begin);
    Object.values(result).forEach((output) => output.dispose());
  }
  tensor.dispose();
  timings.sort((a, b) => a - b);
  measurements.push({
    task: model.task,
    coldSessionLoadMs: loadMs,
    warmSamples: 50,
    warmP50Ms: timings[25],
    warmP95Ms: timings[47],
    rssBeforeSessionBytes: rssBefore,
    rssAfterSessionBytes: rssAfter,
  });
  await session.release();
}
const reportFlag = process.argv.indexOf("--report");
if (reportFlag >= 0) {
  if (!process.argv[reportFlag + 1]) throw new Error("Missing report path.");
  await writeFile(
    resolve(root, process.argv[reportFlag + 1]),
    JSON.stringify(
      {
        runtime: "onnxruntime-web 1.31.1, Node-hosted WASM, one thread",
        node: process.version,
        platform: process.platform,
        modelVersion: manifest.modelVersion,
        limitations:
          "Single-batch synthetic input; excludes feature extraction/worker startup. RSS snapshots include V8/runtime overhead and are not peak or isolated model memory. Not physical-phone measurements.",
        models: measurements,
      },
      null,
      2,
    ) + "\n",
  );
}
