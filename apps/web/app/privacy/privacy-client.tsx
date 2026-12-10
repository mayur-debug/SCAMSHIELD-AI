"use client";
import { useState } from "react";
import {
  clearStoredHistory,
  configureHistory,
  useHistory,
} from "../history-store";
import { useRuntime, clearOfflineData } from "../runtime";
import { ThemeToggle } from "../theme";
export function PrivacyClient() {
  const history = useHistory();
  const runtime = useRuntime();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{
    enabled: boolean;
    days: 7 | 30 | 90;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  async function configure(enabled: boolean, days: 7 | 30 | 90) {
    setDraft({ enabled, days });
    setBusy(true);
    try {
      await configureHistory(enabled, days);
      setStatus("Privacy preferences updated.");
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Preferences could not be saved.",
      );
    } finally {
      setDraft(null);
      setBusy(false);
    }
  }
  return (
    <div className="settings-stack">
      <p className="intro">
        Scans run locally. Submitted text, selected files and decoded QR
        payloads are kept out of persistent history.
      </p>
      <section className="card">
        <h2>Local summary history</h2>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={draft?.enabled ?? history.enabled}
            disabled={!history.ready || busy}
            onChange={(event) =>
              void configure(event.target.checked, history.retentionDays)
            }
          />
          Save future scan summaries
        </label>
        <p>
          Saving starts after you enable it. Turning it off stops new saves.
          Existing summaries remain until deletion or expiry.
        </p>
        <label htmlFor="retention">Delete summaries after</label>
        <select
          id="retention"
          value={draft?.days ?? history.retentionDays}
          disabled={!history.ready || busy}
          onChange={(event) => {
            const days = Number(event.target.value);
            if (days === 7 || days === 30 || days === 90)
              void configure(history.enabled, days);
          }}
        >
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </select>
        <p>
          Expiry is applied when the app opens, regains focus, or remains
          active. Browser storage is accessible to people and extensions with
          access to this browser profile.
        </p>
      </section>
      <section className="card">
        <h2>Offline access</h2>
        <p role="status">{runtime.status}</p>
        <p>
          {runtime.toolsReady
            ? "Image and PDF processing assets are cached on this device."
            : "Text scans work after the app cache is ready. File tools can be prepared for offline use."}
        </p>
        <button
          className="secondary"
          disabled={!runtime.ready || runtime.busy || runtime.toolsReady}
          onClick={() => void runtime.prepareTools()}
        >
          Prepare file tools offline
          {runtime.toolBytes > 0
            ? " (" + Math.ceil(runtime.toolBytes / 1048576) + " MB)"
            : ""}
        </button>
        <p>
          Processing code and English OCR data are downloaded from this app’s
          origin. The download contains public application assets.
        </p>
        {runtime.installAvailable ? (
          <button className="primary" onClick={() => void runtime.install()}>
            Install ScamShield AI
          </button>
        ) : (
          <p>
            Use your browser’s installation menu to add this app when supported.
          </p>
        )}
      </section>
      <section className="card">
        <h2>Appearance</h2>
        <ThemeToggle />
      </section>
      <section className="card">
        <h2>Clear application data</h2>
        <p>
          Delete saved summaries, preferences, this app’s offline assets, and
          current in-memory scan content. Export any history you want to keep
          first.
        </p>
        <button
          className="danger"
          disabled={busy || runtime.busy}
          onClick={() => setConfirmClear(true)}
        >
          Clear all application data
        </button>
        {confirmClear && (
          <div className="notice">
            <p>This deletes the local application data described above.</p>
            <div className="actions">
              <button
                className="danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setStatus("");
                  try {
                    await clearStoredHistory();
                    await clearOfflineData();
                    setStatus("Application data cleared.");
                    setConfirmClear(false);
                  } catch {
                    setStatus(
                      "Some application data could not be cleared. Check browser storage permissions.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Confirm delete application data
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
      </section>
      {history.error && (
        <p role="alert" className="error">
          {history.error}
        </p>
      )}
      <p role="status">{status}</p>
    </div>
  );
}
