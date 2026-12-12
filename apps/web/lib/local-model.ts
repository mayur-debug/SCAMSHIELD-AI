import {
  attachModelAssessment,
  extractModelFeatures,
} from "@scamshield/fraud-engine";
import type {
  AnalysisResult,
  ModelAssessment,
  ModelTask,
} from "@scamshield/shared-types";
import { modelBundle } from "./model-bundle";

export async function addLocalAssessment(
  result: AnalysisResult,
  task: ModelTask,
  content: string,
  signal: AbortSignal,
): Promise<AnalysisResult> {
  const fallback = () => ({
    ...result,
    limitations: [
      ...result.limitations,
      "The local model was unavailable. Rules-only analysis was used.",
    ],
  });
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  try {
    const vector = extractModelFeatures(task, content);
    const worker = new Worker(new URL("./model.worker.ts", import.meta.url), {
      type: "module",
    });
    const assessment = await new Promise<ModelAssessment>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        worker.terminate();
      };
      const cancel = () => {
        finish();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const timer = setTimeout(() => {
        finish();
        reject(new Error("Model time limit reached."));
      }, 20000);
      worker.onerror = () => {
        finish();
        reject(new Error("Model unavailable."));
      };
      worker.onmessage = (
        event: MessageEvent<{ assessment?: ModelAssessment; error?: string }>,
      ) => {
        finish();
        if (event.data.assessment) resolve(event.data.assessment);
        else reject(new Error("Model unavailable."));
      };
      signal.addEventListener("abort", cancel, { once: true });
      worker.postMessage({ task, features: vector }, [
        vector.buffer as ArrayBuffer,
      ]);
    });
    return attachModelAssessment(result, assessment, modelBundle.modelVersion);
  } catch (error) {
    if (signal.aborted) throw error;
    return fallback();
  }
}
