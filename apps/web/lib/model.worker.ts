/// <reference lib="webworker" />
import type { ModelAssessment, ModelTask } from "@scamshield/shared-types";
import { modelBundle } from "./model-bundle";
import { assetPath } from "./paths";

const scope = self as unknown as DedicatedWorkerGlobalScope;
function local(path: string) {
  return new URL(assetPath(path), scope.location.origin).href;
}
async function modelBytes(
  file: string,
  expectedBytes: number,
  sha256: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(local("models/" + file), {
    credentials: "same-origin",
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("Content-Length")) > modelBundle.maxModelBytes
  )
    throw new Error("Model unavailable.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      length += item.value.byteLength;
      if (length > expectedBytes) throw new Error("Invalid model size.");
      chunks.push(item.value);
    }
  } finally {
    await reader.cancel();
  }
  if (length !== expectedBytes) throw new Error("Invalid model size.");
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const actual = [
    ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  ]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  if (actual !== sha256) throw new Error("Model integrity check failed.");
  return bytes;
}
scope.onmessage = async (
  event: MessageEvent<{ task: ModelTask; features: Float32Array }>,
) => {
  const descriptor = modelBundle.models.find(
    (item) => item.task === event.data.task,
  );
  const vector = event.data.features;
  try {
    if (
      !descriptor ||
      !(vector instanceof Float32Array) ||
      vector.length !== descriptor.inputSize ||
      !vector.every(Number.isFinite)
    )
      throw new Error("Invalid model input.");
    // This trusted runtime module stays a same-origin static asset. Only numeric
    // features enter this worker; original content stays in the scanner form.
    const ort = (await import(
      /* webpackIgnore: true */ local("vendor/onnx/ort.wasm.min.mjs")
    )) as typeof import("onnxruntime-web");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.logLevel = "fatal";
    ort.env.wasm.wasmPaths = {
      mjs: local("vendor/onnx/ort-wasm-simd-threaded.mjs"),
      wasm: local("vendor/onnx/ort-wasm-simd-threaded.wasm"),
    };
    const bytes = await modelBytes(
      descriptor.file,
      descriptor.bytes,
      descriptor.sha256,
    );
    const session = await ort.InferenceSession.create(bytes, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
    const input = new ort.Tensor("float32", vector, [1, descriptor.inputSize]);
    try {
      const output = await session.run({ [descriptor.inputName]: input });
      try {
        const probabilities = output[descriptor.outputName];
        const values = probabilities?.data;
        if (
          probabilities?.type !== "float32" ||
          !(values instanceof Float32Array) ||
          values.length !== 2 ||
          !values.every(
            (value) =>
              Number.isFinite(value) && value >= -1e-6 && value <= 1 + 1e-6,
          )
        )
          throw new Error("Invalid model output.");
        const signal = Math.min(1, Math.max(0, values[1] ?? NaN));
        const assessment: ModelAssessment = {
          task: descriptor.task,
          signal,
          threshold: descriptor.threshold,
          positive: signal >= descriptor.threshold,
        };
        scope.postMessage({ assessment });
      } finally {
        Object.values(output).forEach((value) => value.dispose());
      }
    } finally {
      input.dispose();
      await session.release();
    }
  } catch {
    scope.postMessage({
      error: "The local model is unavailable. Rules-only analysis was used.",
    });
  } finally {
    if (vector instanceof Float32Array) vector.fill(0);
  }
};
