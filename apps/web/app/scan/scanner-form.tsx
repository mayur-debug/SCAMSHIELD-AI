"use client";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  analyze,
  InputValidationError,
  limits,
  modelTaskFor,
} from "@scamshield/fraud-engine";
import type { AnalysisResult, ScanType } from "@scamshield/shared-types";
import { scanners } from "../catalog";
import { Result } from "../result";
import { saveResult, clearEvent, useHistory } from "../history-store";
import { extractFile } from "../../lib/extract-file";
import type { ExtractedFile, FileKind } from "../../lib/file-types";
import { inspectQr, type QrPayload } from "../../lib/qr-payload";
import { loadRules } from "../../lib/rules-store";

interface Fields {
  content: string;
  sender: string;
  replyTo: string;
  context: "message" | "job-offer";
}
export function ScannerForm({ type }: { type: ScanType }) {
  const { register, handleSubmit, reset, setValue, control } = useForm<Fields>({
    defaultValues: { content: "", sender: "", replyTo: "", context: "message" },
  });
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [extracted, setExtracted] = useState<ExtractedFile | null>(null);
  const [qr, setQr] = useState<QrPayload | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [modelEnabled, setModelEnabled] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const history = useHistory();
  const isFile = type === "screenshot" || type === "qr" || type === "pdf";
  const content = useWatch({ control, name: "content", defaultValue: "" });
  function clear() {
    controller.current?.abort();
    reset();
    setResult(null);
    setExtracted(null);
    setQr(null);
    setStatus("");
    setError("");
    setBusy(false);
    setModelEnabled(false);
    if (fileInput.current) fileInput.current.value = "";
  }
  useEffect(() => {
    const clearInputs = () => {
      controller.current?.abort();
      reset();
      setResult(null);
      setExtracted(null);
      setQr(null);
      setStatus("");
      setError("");
      setBusy(false);
      setModelEnabled(false);
    };
    window.addEventListener(clearEvent, clearInputs);
    return () => {
      controller.current?.abort();
      window.removeEventListener(clearEvent, clearInputs);
    };
  }, [reset]);

  async function loadFile(file: File) {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    setResult(null);
    setExtracted(null);
    setQr(null);
    setValue("content", "");
    try {
      const data = await extractFile(
        type as FileKind,
        file,
        abort.signal,
        setStatus,
      );
      if (abort.signal.aborted) return;
      const payload = type === "qr" ? inspectQr(data.text) : null;
      setExtracted(data);
      setQr(payload);
      setValue("content", data.text);
      setStatus("Extraction complete. Review the content before analysis.");
    } catch (failure) {
      if (!abort.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "The selected file could not be read.",
        );
    } finally {
      if (controller.current === abort) {
        setBusy(false);
        if (fileInput.current) fileInput.current.value = "";
      }
    }
  }
  async function submit(fields: Fields) {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    setStatus("");
    setResult(null);
    try {
      const sourceType =
        type === "qr"
          ? qr?.kind === "url"
            ? "url"
            : "message"
          : isFile
            ? fields.context
            : type;
      const input = {
        scanType: sourceType,
        content: fields.content,
        ...(type === "email" && fields.sender.trim()
          ? { sender: fields.sender }
          : {}),
        ...(type === "email" && fields.replyTo.trim()
          ? { replyTo: fields.replyTo }
          : {}),
      };
      const activeRules = await loadRules();
      if (abort.signal.aborted) return;
      let analysis = analyze(input, { rulePack: activeRules.pack });
      if (activeRules.sequence === null)
        analysis.limitations.push(activeRules.status);
      const task = modelTaskFor(sourceType);
      const unsupportedModelLanguage =
        task === "sms-spam" &&
        /[\u0900-\u097f\u0a80-\u0aff]/u.test(fields.content);
      if (modelEnabled && unsupportedModelLanguage)
        analysis.limitations.push(
          "The optional SMS model was not run for Hindi/Gujarati script; multilingual phrase rules were used.",
        );
      if (modelEnabled && task && !unsupportedModelLanguage) {
        setStatus("Running local ML assessment…");
        const { addLocalAssessment } = await import("../../lib/local-model");
        if (abort.signal.aborted) return;
        analysis = await addLocalAssessment(
          analysis,
          task,
          fields.content,
          abort.signal,
        );
      }
      if (abort.signal.aborted) return;
      const next: AnalysisResult = {
        ...analysis,
        scanType: type,
        limitations: [
          ...analysis.limitations,
          ...(extracted?.limitations ?? []),
          ...(qr?.limitations ?? []),
        ],
      };
      setResult(next);
      if (!isFile) reset();
      try {
        setStatus(
          (await saveResult(next))
            ? "Analysis complete. Summary saved to local history."
            : "Analysis complete. History is off.",
        );
      } catch (failure) {
        setStatus(
          failure instanceof Error
            ? failure.message
            : "The result could not be saved.",
        );
      }
    } catch (failure) {
      if (abort.signal.aborted) return;
      setError(
        failure instanceof InputValidationError
          ? failure.message
          : "Analysis could not be completed. Check the content and try again.",
      );
    } finally {
      if (controller.current === abort) setBusy(false);
    }
  }
  return (
    <>
      <form
        className="card scanner-panel"
        onSubmit={(event) => void handleSubmit(submit)(event)}
        noValidate
      >
        <h2>{isFile ? "Choose a local file" : "Analyze content"}</h2>
        <p>
          Processing stays on this device. English rules and initial
          Hindi/Gujarati phrase rules are used. Regional accuracy has not been
          measured.
        </p>
        {type !== "email" && type !== "job-offer" && (
          <>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={modelEnabled}
                disabled={busy}
                onChange={(event) => setModelEnabled(event.target.checked)}
              />
              Add local ML assessment
            </label>
            <p className="hint">
              Experimental URL-phishing and English SMS-spam models. The rule
              score stays unchanged. Spam does not establish fraud. Recruitment
              context uses rules only. Prepare ML assets in Privacy for offline
              use.
            </p>
          </>
        )}
        {isFile && (
          <>
            <label htmlFor="scan-file">{scanners[type].input}</label>
            <input
              ref={fileInput}
              id="scan-file"
              type="file"
              accept={
                type === "pdf"
                  ? "application/pdf,.pdf"
                  : "image/png,image/jpeg,.png,.jpg,.jpeg"
              }
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void loadFile(file);
              }}
            />
            <p className="hint">
              Up to 5 MB.{" "}
              {type === "pdf"
                ? "Up to 20 pages with selectable text."
                : "PNG or JPEG, up to 4096 px per side and 8 megapixels."}
            </p>
          </>
        )}
        {type === "email" && (
          <div className="field-grid">
            <div>
              <label htmlFor="sender">Sender mailbox (optional)</label>
              <input
                id="sender"
                {...register("sender")}
                maxLength={limits.emailCharacters}
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="reply-to">Reply-to mailbox (optional)</label>
              <input
                id="reply-to"
                {...register("replyTo")}
                maxLength={limits.emailCharacters}
                autoComplete="off"
              />
            </div>
          </div>
        )}
        {(!isFile || extracted) && (
          <>
            <label htmlFor="scan-input">
              {isFile ? "Extracted content" : scanners[type].input}
            </label>
            <textarea
              id="scan-input"
              {...register("content")}
              rows={type === "url" ? 3 : 7}
              maxLength={
                type === "url" || type === "qr"
                  ? limits.urlCharacters
                  : limits.textCharacters
              }
              readOnly={type === "qr"}
              placeholder={scanners[type].placeholder}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />
            <p className="hint">
              {content.length.toLocaleString()} /{" "}
              {(type === "url" || type === "qr"
                ? limits.urlCharacters
                : limits.textCharacters
              ).toLocaleString()}{" "}
              characters
            </p>
          </>
        )}
        {extracted?.confidence !== undefined && (
          <p>
            OCR confidence {Math.round(extracted.confidence)}%. Recognition
            confidence describes extracted text quality.
          </p>
        )}
        {isFile && type !== "qr" && extracted && (
          <>
            <label htmlFor="context">Check extracted text as</label>
            <select id="context" {...register("context")}>
              <option value="message">General message</option>
              <option value="job-offer">Job or internship offer</option>
            </select>
          </>
        )}
        {qr && (
          <div className="qr-info">
            <h3>
              QR payload ·{" "}
              {qr.kind === "payment" ? "UPI payment request" : qr.kind}
            </h3>
            {qr.fields.length > 0 && (
              <dl>
                {qr.fields.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p>
              {qr.limitations.join(" ")} Review the destination or recipient
              before taking action elsewhere.
            </p>
          </div>
        )}
        <div className="actions">
          <button
            className="primary"
            type="submit"
            disabled={busy || !content.trim()}
          >
            Analyze {isFile ? "extracted content" : "content"}
          </button>
          {busy && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                controller.current?.abort();
                setBusy(false);
                setStatus("Processing cancelled.");
              }}
            >
              Cancel processing
            </button>
          )}
          <button className="secondary" type="button" onClick={clear}>
            Clear inputs and result
          </button>
        </div>
        <p role="status" aria-live="polite">
          {status}
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {history.error && <p className="hint">{history.error}</p>}
      </form>
      {result && <Result result={result} />}
    </>
  );
}
