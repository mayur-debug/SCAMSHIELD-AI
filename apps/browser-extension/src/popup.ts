import { defaults, shouldWarn, toSummary } from "./policy";
import {
  applyTheme,
  el,
  errorText,
  friendlyCategory,
  node,
  request,
  requestRaw,
} from "./ui";
import { currentTabUrl, scanUrl } from "./url-input";
import type { AnalysisResult } from "@scamshield/shared-types";
import { guidancePanel } from "./guidance-ui";
import { bundledRulePack } from "@scamshield/fraud-engine";

let preferences = defaults().preferences;
let storageAvailable = false;
const input = el<HTMLTextAreaElement>("url");
const status = el("status");
const result = el("result");
function showHistoryStatus() {
  el("history-status").textContent = preferences.historyEnabled
    ? "History on · summaries only. URLs are never saved."
    : "History off · URLs and results stay in this popup.";
}
async function refresh() {
  try {
    const state = await request({ type: "get" });
    preferences = state.preferences;
    storageAvailable = true;
    applyTheme(preferences.theme);
    showHistoryStatus();
  } catch (error) {
    storageAvailable = false;
    status.textContent = errorText(error);
  }
}
void refresh();
chrome.storage.onChanged.addListener(() => {
  void refresh();
});

el("current-tab").addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    input.value = currentTabUrl(tab?.url);
    status.textContent =
      "Address loaded for review. Choose Analyze URL to check it locally.";
    result.hidden = true;
    result.replaceChildren();
    input.focus();
  } catch (error) {
    status.textContent = errorText(error);
  }
});
el("settings").addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

function render(analysis: AnalysisResult) {
  result.replaceChildren();
  result.hidden = false;
  const heading = node(
    "h2",
    `${friendlyCategory(analysis.category)} risk · ${analysis.score}/100`,
  );
  heading.id = "result-title";
  heading.tabIndex = -1;
  result.dataset.risk = analysis.category;
  result.append(
    heading,
    node("p", "Explainable rules · engine " + analysis.engineVersion, "hint"),
  );
  if (shouldWarn(analysis.score, preferences)) {
    const warning = node(
      "div",
      "Pause before proceeding. Verify this address through a source you already trust.",
      "warning",
    );
    warning.setAttribute("role", "alert");
    result.append(warning);
  }
  result.append(node("h3", "What we noticed"));
  const indicators = node("ul");
  for (const indicator of analysis.indicators)
    indicators.append(
      node("li", `${indicator.explanation} (+${indicator.weight ?? 0})`),
    );
  if (!analysis.indicators.length)
    indicators.append(
      node(
        "li",
        "No configured indicators matched. A low score does not establish safety.",
      ),
    );
  result.append(indicators, node("h3", "What you can do"));
  const actions = node("ul");
  for (const action of analysis.recommendedActions)
    actions.append(node("li", action));
  result.append(actions);
  const details = node("details");
  details.append(node("summary", "Limits of this check"));
  const limits = node("ul");
  for (const limitation of analysis.limitations)
    limits.append(node("li", limitation));
  details.append(limits);
  result.append(details);
  result.append(
    node("p", "Rule pack " + (analysis.rulePackVersion ?? "legacy"), "hint"),
    guidancePanel(analysis, preferences.language ?? "en"),
  );
  const clear = node("button", "Clear result", "secondary full");
  clear.type = "button";
  clear.addEventListener("click", () => {
    result.replaceChildren();
    result.hidden = true;
    status.textContent = "Result cleared.";
    input.focus();
  });
  result.append(clear);
  heading.focus();
}
el<HTMLFormElement>("scan-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  result.hidden = true;
  result.replaceChildren();
  let analysis: AnalysisResult;
  const value = input.value;
  try {
    let pack = bundledRulePack;
    let ruleWarning = "";
    try {
      const response = await requestRaw({ type: "rules-get" });
      if (response.rules) {
        pack = response.rules.pack;
        if (response.rules.sequence === null)
          ruleWarning = response.rules.status;
      }
    } catch {
      ruleWarning =
        "Saved rule settings could not be read. Bundled rules were used.";
    }
    analysis = scanUrl(value, pack);
    if (ruleWarning) analysis.limitations.push(ruleWarning);
  } catch {
    status.textContent =
      "Enter a valid HTTP(S) URL or domain (up to 8,192 characters). Private browser pages and other schemes are unsupported.";
    input.focus();
    return;
  }
  input.value = "";
  // Refresh consent before saving; the repository checks consent again atomically.
  await refresh();
  render(analysis);
  if (!storageAvailable) {
    status.textContent =
      "Analysis complete. Storage unavailable; nothing was saved.";
    return;
  }
  if (!preferences.historyEnabled) {
    status.textContent = "Analysis complete. Nothing was saved.";
    return;
  }
  try {
    const state = await request({ type: "save", summary: toSummary(analysis) });
    status.textContent = state.scans.some((s) => s.id === analysis.id)
      ? "Analysis complete. Summary saved locally; no URL saved."
      : "Analysis complete. History is off; nothing was saved.";
  } catch (error) {
    status.textContent = errorText(error);
  }
});
