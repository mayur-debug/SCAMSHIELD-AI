/// <reference lib="webworker" />
import jsQR from "jsqr";
import { validateImage, fileLimits } from "./file-policy";
import type { ExtractedFile, FileKind, FileWorkerResponse } from "./file-types";
import { assetPath } from "./paths";

const scope = self as unknown as DedicatedWorkerGlobalScope;
function progress(message: string) {
  scope.postMessage({ progress: message } satisfies FileWorkerResponse);
}
function local(path: string) {
  return new URL(assetPath(path), scope.location.origin).href;
}

async function readQr(file: File): Promise<ExtractedFile> {
  await validateImage(file);
  progress("Decoding QR image…");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context)
      throw new Error("Image processing is unavailable in this browser.");
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const code = jsQR(image.data, image.width, image.height, {
      inversionAttempts: "attemptBoth",
    });
    if (!code?.data.trim())
      throw new Error(
        "No readable QR code was found. Select a clear, uncropped image.",
      );
    if (code.data.length > 8192)
      throw new Error("The QR payload exceeds 8192 characters.");
    return {
      text: code.data,
      limitations: [
        "One QR code was decoded from the selected image. Other codes may be present.",
      ],
    };
  } finally {
    bitmap.close();
  }
}
async function readScreenshot(file: File): Promise<ExtractedFile> {
  await validateImage(file);
  progress("Loading local English OCR…");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    workerPath: local("vendor/ocr/worker.min.js"),
    corePath: local("vendor/ocr/core"),
    langPath: local("vendor/ocr/lang"),
    workerBlobURL: false,
    cacheMethod: "none",
    logger: (event) => {
      if (event.status === "recognizing text") progress("Recognizing text…");
    },
    errorHandler: () => {},
  });
  try {
    const { data } = await worker.recognize(file);
    if (!data.text.trim())
      throw new Error(
        "No readable text was found. Try a clearer English screenshot.",
      );
    if (data.text.length > fileLimits.text)
      throw new Error("Extracted text exceeds 20,000 characters.");
    return {
      text: data.text,
      ...(Number.isFinite(data.confidence)
        ? { confidence: data.confidence }
        : {}),
      limitations: [
        "English OCR can miss or misread text, links and amounts. Review the extracted text before analysis.",
      ],
    };
  } finally {
    await worker.terminate();
  }
}
scope.onmessage = async (
  event: MessageEvent<{ kind: Exclude<FileKind, "pdf">; file: File }>,
) => {
  try {
    const { kind, file } = event.data;
    const result =
      kind === "qr" ? await readQr(file) : await readScreenshot(file);
    scope.postMessage({ result } satisfies FileWorkerResponse);
  } catch (error) {
    // Library errors may contain document internals. Only our bounded policy errors are shown.
    const safe =
      error instanceof Error &&
      /^(Select|Only |The image|Image dimensions|No readable|No readable QR|The QR payload|Extracted text|PDFs must|PDF text|The PDF contains|This PDF)/u.test(
        error.message,
      );
    scope.postMessage({
      error: safe
        ? (error as Error).message
        : "The file could not be read. It may be malformed, unsupported, or missing a local processing asset.",
    } satisfies FileWorkerResponse);
  }
};
