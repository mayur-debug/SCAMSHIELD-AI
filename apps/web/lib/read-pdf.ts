import { validatePdf, fileLimits } from "./file-policy";
import type { ExtractedFile } from "./file-types";
import { assetPath } from "./paths";

export async function readPdf(
  file: File,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<ExtractedFile> {
  await validatePdf(file);
  onProgress("Extracting local PDF text…");
  const pdf = await import("pdfjs-dist");
  if (signal.aborted) throw new Error("Processing cancelled.");
  const local = (path: string) =>
    new URL(assetPath(path), window.location.origin).href;
  pdf.GlobalWorkerOptions.workerSrc = local("vendor/pdf/pdf.worker.min.mjs");
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    verbosity: 0,
    stopAtErrors: true,
    enableXfa: false,
    useSystemFonts: false,
    disableFontFace: true,
    useWasm: false,
    cMapUrl: local("vendor/pdf/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: local("vendor/pdf/standard_fonts/"),
    maxImageSize: fileLimits.pixels,
    disableAutoFetch: true,
    disableStream: true,
  });
  let failureReason = "";
  const stop = () => {
    failureReason = "Processing cancelled.";
    void task.destroy();
  };
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(() => {
    failureReason =
      "PDF processing time limit reached. Try a smaller document.";
    void task.destroy();
  }, 30000);
  task.onPassword = () => {
    failureReason = "Password-protected PDFs are unsupported.";
    void task.destroy();
  };
  try {
    const document = await task.promise;
    if (document.numPages > fileLimits.pages)
      throw new Error("PDFs must contain at most 20 pages.");
    let text = "";
    const links: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      onProgress(
        "Reading PDF page " + pageNumber + " of " + document.numPages + "…",
      );
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
        if (text.length > fileLimits.text)
          throw new Error("PDF text exceeds 20,000 characters.");
      }
      const annotations: unknown[] = await page.getAnnotations();
      for (const annotation of annotations) {
        if (
          annotation &&
          typeof annotation === "object" &&
          "url" in annotation &&
          typeof annotation.url === "string"
        ) {
          links.push(annotation.url);
          if (links.length > 20)
            throw new Error("The PDF contains more than 20 embedded links.");
        }
      }
      text += "\n";
      page.cleanup();
    }
    if (!text.trim())
      throw new Error(
        "This PDF has no extractable text. Image-only PDFs require OCR and are unsupported here.",
      );
    const combined =
      text +
      (links.length
        ? "\nEmbedded link destinations\n" + [...new Set(links)].join("\n")
        : "");
    if (combined.length > fileLimits.text)
      throw new Error("PDF text and embedded links exceed 20,000 characters.");
    return {
      text: combined,
      limitations: [
        "PDF text order and embedded link extraction can be incomplete. Attachments, signatures, scripts and visual authenticity were not inspected.",
      ],
    };
  } catch (error) {
    if (failureReason) throw new Error(failureReason);
    const safe =
      error instanceof Error &&
      /^(PDFs must|PDF text|The PDF contains|This PDF)/u.test(error.message);
    throw new Error(
      safe
        ? (error as Error).message
        : "The PDF could not be read. It may be malformed, unsupported, or missing a local processing asset.",
    );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    await task.destroy();
  }
}
