"use client";
import Link from "next/link";
import { useState } from "react";
import {
  useHistory,
  clearHistory,
  deleteScan,
  importHistory,
} from "../history-store";
import {
  decodeImport,
  download,
  exportCsv,
  exportJson,
  maxImportBytes,
} from "../../lib/history";
import { riskLabels } from "../result";
import { scanners } from "../catalog";
export function HistoryClient() {
  const history = useHistory();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  async function action(operation: () => Promise<unknown>, success: string) {
    setBusy(true);
    setStatus("");
    try {
      await operation();
      setStatus(success);
    } catch {
      setStatus(
        "History could not be updated. Check storage permissions and available space.",
      );
    } finally {
      setBusy(false);
      setConfirmClear(false);
    }
  }
  return (
    <>
      <p className="intro">
        Only scores, scan types, timestamps and indicator IDs are saved.{" "}
        {history.enabled ? "Saving is enabled." : "Saving is off."}{" "}
        <Link href="/privacy">Manage privacy</Link>
      </p>
      <p>
        Summaries expire after {history.retentionDays} days when the app is
        open. Up to 200 recent scans are retained.
      </p>
      {history.error && (
        <p role="alert" className="error">
          {history.error}
        </p>
      )}
      <div className="actions">
        <button
          className="secondary"
          disabled={!history.scans.length}
          onClick={() =>
            download(
              exportJson(history.scans),
              "scamshield-history.json",
              "application/json",
            )
          }
        >
          Export JSON
        </button>
        <button
          className="secondary"
          disabled={!history.scans.length}
          onClick={() =>
            download(
              exportCsv(history.scans),
              "scamshield-history.csv",
              "text/csv",
            )
          }
        >
          Export CSV
        </button>
        <button
          className="danger"
          disabled={!history.scans.length || busy}
          onClick={() => setConfirmClear(true)}
        >
          Clear history
        </button>
      </div>
      {confirmClear && (
        <div className="notice">
          <p>Delete all saved summaries from this browser?</p>
          <div className="actions">
            <button
              className="danger"
              disabled={busy}
              onClick={() => void action(clearHistory, "History cleared.")}
            >
              Confirm clear history
            </button>
            <button
              className="secondary"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      <section className="card">
        <h2>Import summary history</h2>
        <p>
          Import an exported JSON file, up to 256 KB and 200 summaries. Existing
          IDs are preserved. Expired entries are discarded.
        </p>
        <label htmlFor="history-file">History JSON file</label>
        <input
          id="history-file"
          type="file"
          accept=".json,application/json"
          disabled={!history.ready || !history.enabled || busy}
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            setBusy(true);
            try {
              if (file.size > maxImportBytes) throw new Error("Too large");
              const incoming = decodeImport(await file.text());
              await importHistory(incoming);
              setStatus(
                "Import complete. Valid summaries within the retention period were merged.",
              );
            } catch {
              setStatus(
                "Import rejected. Use an exported ScamShield JSON file with valid summary fields, dates and scores.",
              );
            } finally {
              input.value = "";
              setBusy(false);
            }
          }}
        />
        {!history.enabled && (
          <p>Enable saving in Privacy settings before importing history.</p>
        )}
      </section>
      <p role="status">{status}</p>
      <section className="card">
        <h2>Saved summaries</h2>
        {history.scans.length ? (
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Local scan summaries</caption>
              <thead>
                <tr>
                  <th scope="col">Scanner and date</th>
                  <th scope="col">Risk indicators</th>
                  <th scope="col">Manage</th>
                </tr>
              </thead>
              <tbody>
                {history.scans.map((scan) => (
                  <tr key={scan.id}>
                    <td>
                      {scanners[scan.scanType].title}
                      <small>
                        {new Date(scan.analyzedAt).toLocaleString()}
                      </small>
                      <details>
                        <summary>Summary metadata</summary>
                        <p>
                          {scan.id} · Engine {scan.engineVersion}
                        </p>
                        <p>
                          {scan.indicatorIds.join(", ") ||
                            "No matching indicators"}
                        </p>
                      </details>
                    </td>
                    <td>
                      <span className={"risk-label risk-" + scan.category}>
                        {riskLabels[scan.category]} · {scan.score}/100
                      </span>
                    </td>
                    <td>
                      <button
                        className="secondary"
                        disabled={busy}
                        aria-label={"Delete scan " + scan.id}
                        onClick={() =>
                          void action(
                            () => deleteScan(scan.id),
                            "Scan deleted.",
                          )
                        }
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No saved scans.</p>
        )}
      </section>
    </>
  );
}
