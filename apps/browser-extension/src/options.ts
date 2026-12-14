import {
  defaults,
  exportCsv,
  exportJson,
  maxImportBytes,
  storageKey,
  type Preferences,
} from "./policy";
import {
  applyTheme,
  download,
  el,
  errorText,
  friendlyCategory,
  node,
  request,
  requestRaw,
} from "./ui";
import type { Request } from "./protocol";
import { maxRuleFileBytes } from "@scamshield/fraud-engine";

let state = defaults();
let available = false;
const status = el("status");
const historyEnabled = el<HTMLInputElement>("history-enabled");
const warningEnabled = el<HTMLInputElement>("warning-enabled");
const retention = el<HTMLSelectElement>("retention");
const threshold = el<HTMLSelectElement>("threshold");
const theme = el<HTMLSelectElement>("theme");
const file = el<HTMLInputElement>("import");
function render() {
  applyTheme(state.preferences.theme);
  historyEnabled.checked = state.preferences.historyEnabled;
  warningEnabled.checked = state.preferences.warningEnabled;
  retention.value = String(state.preferences.retentionDays);
  threshold.value = String(state.preferences.warningThreshold);
  theme.value = state.preferences.theme;
  el<HTMLSelectElement>("guidance-language").value =
    state.preferences.language ?? "en";
  for (const control of [
    historyEnabled,
    warningEnabled,
    retention,
    threshold,
    theme,
  ])
    control.disabled = !available;
  threshold.disabled = !available || !warningEnabled.checked;
  file.disabled = !available || !historyEnabled.checked;
  el<HTMLButtonElement>("clear").disabled =
    !available || state.scans.length === 0;
  for (const id of ["export-json", "export-csv"])
    el<HTMLButtonElement>(id).disabled = !available || state.scans.length === 0;
  el("count").textContent = `${state.scans.length} / 200`;
  el("empty").hidden = state.scans.length > 0;
  const list = el("history");
  list.replaceChildren();
  for (const scan of state.scans) {
    const article = node("article", undefined, "history-item");
    const info = node("div");
    info.append(
      node(
        "h3",
        `${scan.scanType} · ${friendlyCategory(scan.category)} risk · ${scan.score}/100`,
      ),
    );
    info.append(
      node(
        "p",
        `${new Date(scan.analyzedAt).toLocaleString()} · Engine ${scan.engineVersion} · ${scan.method}${scan.modelVersion ? " / model " + scan.modelVersion : ""}`,
        "hint",
      ),
    );
    info.append(
      node(
        "p",
        scan.indicatorIds.length
          ? scan.indicatorIds.join(" · ")
          : "No configured indicators matched.",
        "indicator-ids",
      ),
    );
    const remove = node("button", "Delete", "text-button");
    remove.setAttribute("aria-label", `Delete summary ${scan.id}`);
    remove.addEventListener("click", () => {
      void mutate({ type: "delete", id: scan.id }, "Summary deleted.");
    });
    article.append(info, remove);
    list.append(article);
  }
}
async function refresh() {
  try {
    state = await request({ type: "get" });
    available = true;
  } catch (error) {
    available = false;
    status.textContent = errorText(error);
  }
  render();
}
async function mutate(action: Request, success: string) {
  try {
    state = await request(action);
    available = true;
    status.textContent = success;
  } catch (error) {
    status.textContent = errorText(error);
  }
  render();
}
function confirmDeletion(text: string): Promise<boolean> {
  const dialog = el<HTMLDialogElement>("confirm-dialog");
  el("confirm-text").textContent = text;
  dialog.returnValue = "cancel";
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener(
      "close",
      () => resolve(dialog.returnValue === "confirm"),
      { once: true },
    ),
  );
}
historyEnabled.addEventListener("change", async () => {
  const enabled = historyEnabled.checked;
  if (
    !enabled &&
    state.scans.length &&
    !(await confirmDeletion("Turn off history and delete all saved summaries?"))
  ) {
    render();
    return;
  }
  await mutate(
    { type: "preferences", patch: { historyEnabled: enabled } },
    enabled
      ? "Summary history enabled. Future scans may save summaries locally."
      : "History is off. Saved summaries deleted.",
  );
});
warningEnabled.addEventListener("change", () => {
  void mutate(
    { type: "preferences", patch: { warningEnabled: warningEnabled.checked } },
    "Warning setting saved.",
  );
});
retention.addEventListener("change", () => {
  void mutate(
    {
      type: "preferences",
      patch: {
        retentionDays: Number(retention.value) as Preferences["retentionDays"],
      },
    },
    "Retention saved. Expired summaries removed.",
  );
});
threshold.addEventListener("change", () => {
  void mutate(
    {
      type: "preferences",
      patch: {
        warningThreshold: Number(
          threshold.value,
        ) as Preferences["warningThreshold"],
      },
    },
    "Warning threshold saved.",
  );
});
theme.addEventListener("change", () => {
  void mutate(
    {
      type: "preferences",
      patch: { theme: theme.value as Preferences["theme"] },
    },
    "Appearance saved.",
  );
});
el("export-json").addEventListener("click", async () => {
  await refresh();
  if (!available) return;
  download(
    exportJson(state.scans),
    "scamshield-summaries.json",
    "application/json",
  );
  status.textContent = "Summary JSON exported. No URLs or content included.";
});
el("export-csv").addEventListener("click", async () => {
  await refresh();
  if (!available) return;
  download(exportCsv(state.scans), "scamshield-summaries.csv", "text/csv");
  status.textContent = "Summary CSV exported. No URLs or content included.";
});
file.addEventListener("change", async () => {
  const selected = file.files?.[0];
  file.value = "";
  if (!selected) return;
  if (selected.size > maxImportBytes) {
    status.textContent = "Import files must be at most 256 KB.";
    return;
  }
  try {
    await mutate(
      { type: "import", text: await selected.text() },
      "Valid summaries imported. Expired records discarded.",
    );
  } catch {
    status.textContent = "The selected file could not be read.";
  }
});
el("clear").addEventListener("click", async () => {
  if (
    await confirmDeletion(
      "Delete all saved summaries? Your preferences will stay.",
    )
  )
    await mutate({ type: "clear" }, "History cleared.");
});
el("reset").addEventListener("click", async () => {
  if (
    await confirmDeletion(
      "Delete all saved summaries and reset every extension preference?",
    )
  )
    await mutate({ type: "reset" }, "Local data reset. History is off.");
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[storageKey]) void refresh();
});
render();
void refresh();
el<HTMLSelectElement>("guidance-language").addEventListener(
  "change",
  (event) => {
    void mutate(
      {
        type: "preferences",
        patch: {
          language: (event.target as HTMLSelectElement)
            .value as Preferences["language"],
        },
      },
      "Guidance language saved.",
    );
  },
);
async function refreshRules() {
  try {
    const response = await requestRaw({ type: "rules-get" });
    if (response.rules)
      el("rules-info").textContent =
        `${response.rules.status} Pack ${response.rules.pack.version} · sequence ${response.rules.sequence ?? "unavailable"}`;
  } catch {
    el("rules-info").textContent =
      "Rule settings are unavailable. Scanning can use bundled rules.";
  }
}
el<HTMLInputElement>("rule-file").addEventListener("change", async (event) => {
  const control = event.target as HTMLInputElement;
  const file = control.files?.[0];
  control.value = "";
  if (!file) return;
  if (file.size > maxRuleFileBytes) {
    el("rules-status").textContent = "Rule files must be at most 128 KiB.";
    return;
  }
  control.disabled = true;
  try {
    await requestRaw({ type: "rules-import", text: await file.text() });
    el("rules-status").textContent =
      "Verified rule update installed. Future scans will use it.";
    await refreshRules();
  } catch (error) {
    el("rules-status").textContent = errorText(error);
  } finally {
    control.disabled = false;
  }
});
el("rules-restore").addEventListener("click", async () => {
  try {
    await requestRaw({ type: "rules-restore" });
    el("rules-status").textContent =
      "Bundled rules restored. Older releases remain blocked.";
    await refreshRules();
  } catch (error) {
    el("rules-status").textContent = errorText(error);
  }
});
chrome.storage.onChanged.addListener(() => {
  void refreshRules();
});
void refreshRules();
