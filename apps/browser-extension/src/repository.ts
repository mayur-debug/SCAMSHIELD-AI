import {
  decodeImport,
  decodeState,
  defaults,
  merge,
  prune,
  type ExtensionState,
} from "./policy";
import { requestSchema, type Response } from "./protocol";

export interface Store {
  read(): Promise<unknown>;
  write(state: ExtensionState): Promise<void>;
}
// A single service worker owns every read-modify-write, including retention cleanup.
export class Repository {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly store: Store,
    private readonly now = () => Date.now(),
  ) {}
  handle(raw: unknown): Promise<Response> {
    const work = this.tail.then(async (): Promise<Response> => {
      const request = requestSchema.safeParse(raw);
      if (!request.success)
        return { ok: false, error: "Invalid extension request." };
      try {
        // Reset remains available even when saved data is corrupt.
        if (request.data.type === "reset") {
          const state = defaults();
          await this.store.write(state);
          return { ok: true, state };
        }
        const saved = await this.store.read();
        let state: ExtensionState;
        try {
          state = decodeState(saved, this.now());
        } catch {
          return {
            ok: false,
            error:
              "Saved data is invalid. Scanning is available; reset local data in settings to restore history.",
          };
        }
        const action = request.data;
        // Chrome may reorder stored object keys. Compare canonical parsed
        // state to itself, so a read does not become an unnecessary write.
        const before = JSON.stringify(state);
        const needsCleanup =
          saved === undefined ||
          (saved as ExtensionState).scans.length !== state.scans.length;
        if (action.type === "preferences") {
          state.preferences = { ...state.preferences, ...action.patch };
          state.scans = state.preferences.historyEnabled
            ? prune(state.scans, state.preferences.retentionDays, this.now())
            : [];
        } else if (action.type === "save") {
          if (!state.preferences.historyEnabled) return { ok: true, state };
          // The second validation also enforces future-date checks on RPC summaries.
          const checked = decodeImport(
            JSON.stringify({ version: 1, scans: [action.summary] }),
            this.now(),
          );
          state.scans = merge(
            state.scans,
            checked,
            state.preferences.retentionDays,
            this.now(),
          );
        } else if (action.type === "import") {
          if (!state.preferences.historyEnabled)
            return {
              ok: false,
              error: "Enable summary history before importing.",
            };
          try {
            state.scans = merge(
              state.scans,
              decodeImport(action.text, this.now()),
              state.preferences.retentionDays,
              this.now(),
            );
          } catch {
            return {
              ok: false,
              error:
                "Import rejected. Use a valid version 1 summary export (200 records, 256 KB maximum).",
            };
          }
        } else if (action.type === "delete") {
          state.scans = state.scans.filter((s) => s.id !== action.id);
        } else if (action.type === "clear") state.scans = [];
        // A read persists expiry too; no background browsing monitor or alarm is needed.
        state = decodeState(state, this.now());
        if (needsCleanup || before !== JSON.stringify(state))
          await this.store.write(state);
        return { ok: true, state };
      } catch {
        return {
          ok: false,
          error:
            "Local storage is unavailable or full. No change was confirmed. Scanning still works without saving.",
        };
      }
    });
    this.tail = work.catch(() => undefined);
    return work;
  }
}
