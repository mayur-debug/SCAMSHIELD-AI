import type { ExtractedFile, FileKind, FileWorkerResponse } from "./file-types";
export async function extractFile(
  kind: FileKind,
  file: File,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<ExtractedFile> {
  if (signal.aborted) throw new Error("Processing cancelled.");
  if (kind === "pdf") {
    const { readPdf } = await import("./read-pdf");
    return readPdf(file, signal, onProgress);
  }
  const worker = new Worker(new URL("./file.worker.ts", import.meta.url), {
    type: "module",
  });
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
    };
    const cancel = () => {
      finish();
      reject(new Error("Processing cancelled."));
    };
    const timer = setTimeout(
      () => {
        finish();
        reject(
          new Error(
            "Processing time limit reached. Try a smaller or clearer file.",
          ),
        );
      },
      kind === "screenshot" ? 90000 : 30000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = () => {
      finish();
      reject(
        new Error(
          "The local processing worker could not start. Prepare offline tools or check browser support.",
        ),
      );
    };
    worker.onmessage = (event: MessageEvent<FileWorkerResponse>) => {
      if ("progress" in event.data) onProgress(event.data.progress);
      else if ("error" in event.data) {
        finish();
        reject(new Error(event.data.error));
      } else if ("result" in event.data) {
        finish();
        resolve(event.data.result);
      }
    };
    worker.postMessage({ kind, file });
  });
}
