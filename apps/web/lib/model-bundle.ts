import { z } from "zod";
import manifest from "../../../resources/models/manifest.json";
import { modelFeatureVersion, modelInputSize } from "@scamshield/fraud-engine";

const descriptor = z
  .strictObject({
    task: z.enum(["url-phishing", "sms-spam"]),
    version: z.literal("0.5.0"),
    file: z.string().regex(/^(?:url-phishing|sms-spam)\.onnx$/u),
    bytes: z.number().int().min(1).max(2097152),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    inputSize: z.number().int(),
    inputName: z.string().min(1).max(64),
    outputName: z.string().min(1).max(64),
    threshold: z.number().gt(0).lt(1),
    positiveLabel: z.enum(["phishing", "spam"]),
  })
  .refine(
    (item) =>
      item.file === item.task + ".onnx" &&
      item.inputSize === modelInputSize(item.task),
  );
export const modelBundle = z
  .strictObject({
    version: z.literal(1),
    featureVersion: z.string(),
    modelVersion: z.literal("0.5.0"),
    runtimeVersion: z.literal("1.31.1"),
    maxModelBytes: z.literal(2097152),
    models: z.array(descriptor).length(2),
  })
  .refine(
    (value) =>
      value.featureVersion === modelFeatureVersion &&
      new Set(value.models.map((item) => item.task)).size === 2,
  )
  .parse(manifest);
