export interface ExtractedFile {
  text: string;
  confidence?: number;
  limitations: string[];
}
export type FileKind = "screenshot" | "qr" | "pdf";
export type FileWorkerResponse =
  { progress: string } | { result: ExtractedFile } | { error: string };
