"use client";
import { useEffect, useState } from "react";
import { maxRuleFileBytes } from "@scamshield/fraud-engine";
import {
  importRules,
  loadRules,
  restoreBundledRules,
  rulesChanged,
} from "../../lib/rules-store";

export function RuleControls() {
  const [details, setDetails] = useState("Loading bundled rule information…");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void loadRules().then((state) => {
        if (alive)
          setDetails(
            `${state.status} Pack ${state.pack.version} · highest sequence ${state.sequence ?? "unavailable"}`,
          );
      });
    };
    refresh();
    window.addEventListener(rulesChanged, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      alive = false;
      window.removeEventListener(rulesChanged, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return (
    <section className="card">
      <h2>Signed offline rule updates</h2>
      <p>{details}</p>
      <p>
        Select a rule file from a source you trust. This app verifies its
        bundled publisher key, integrity, compatibility, dates and release
        sequence before saving it. No download or upload occurs here.
      </p>
      <label htmlFor="rule-file">
        Import signed rule file (128 KiB maximum)
      </label>
      <input
        id="rule-file"
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (file.size > maxRuleFileBytes) {
            setMessage("Rule files must be at most 128 KiB.");
            return;
          }
          setBusy(true);
          try {
            const version = await importRules(await file.text());
            setMessage(
              `Verified rule pack ${version} installed. Future scans will use it.`,
            );
          } catch {
            setMessage(
              "Rule import rejected or could not be saved. Check the signature, engine, dates and sequence. Your current rules were retained.",
            );
          } finally {
            setBusy(false);
          }
        }}
      />
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await restoreBundledRules();
            setMessage(
              "Bundled rules restored. Older signed releases remain blocked.",
            );
          } catch {
            setMessage(
              "Rule settings could not be changed. Clear application data if saved metadata is corrupt.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Restore bundled rules
      </button>
      <p className="hint">
        Expired or invalid saved updates fall back to bundled rules. Full
        application-data deletion also removes the sequence record; restoring
        bundled rules preserves it. Updates contain data only, never code.
      </p>
      <p role="status">{message}</p>
    </section>
  );
}
