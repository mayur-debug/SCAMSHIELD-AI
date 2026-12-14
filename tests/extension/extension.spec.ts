import {
  test as base,
  expect,
  chromium,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { readFile } from "node:fs/promises";
import {
  defaults,
  storageKey,
  toSummary,
  type ExtensionState,
} from "../../apps/browser-extension/src/policy";
import { analyze } from "../../packages/fraud-engine/src/index";
import signedRules from "../../resources/test-vectors/signed-rules.v1.json";

declare const chrome: {
  runtime: {
    sendMessage(
      message: unknown,
    ): Promise<{ ok: boolean; state: ExtensionState; error?: string }>;
    getManifest(): {
      permissions: string[];
      host_permissions?: string[];
      content_scripts?: unknown[];
    };
  };
  storage: {
    local: {
      get(key?: string | null): Promise<Record<string, unknown>>;
      set(value: Record<string, unknown>): Promise<void>;
    };
    sync: { get(key?: null): Promise<Record<string, unknown>> };
  };
};
const test = base.extend<{
  extensionContext: BrowserContext;
  extensionId: string;
  popup: Page;
}>({
  extensionContext: async ({}, provide) => {
    const extension = path.resolve("apps/browser-extension/dist");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        "--enable-unsafe-extension-debugging",
      ],
    });
    await context.addInitScript(() => {
      const reports: string[] = [];
      (
        globalThis as typeof globalThis & { extensionCspReports: string[] }
      ).extensionCspReports = reports;
      document.addEventListener("securitypolicyviolation", (event) =>
        reports.push(event.violatedDirective),
      );
    });
    await provide(context);
    await context.close();
  },
  extensionId: async ({ extensionContext: context }, provide) => {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    await provide(new URL(worker.url()).host);
  },
  popup: async ({ extensionContext: context, extensionId }, provide) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(page.locator("#history-status")).toHaveText(/History off/u);
    await provide(page);
  },
});
async function optionsPage(context: BrowserContext, id: string) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/options.html`);
  await expect(page.locator("#history-enabled")).toBeEnabled();
  return page;
}
async function scan(
  page: Page,
  url = "http://paypa1-login.example.com:8080/verify?password=private-test-marker&token=abc",
) {
  await page.getByLabel("URL to check", { exact: true }).fill(url);
  await page.getByRole("button", { name: "Analyze URL" }).click();
  await expect(page.locator("#result")).toBeVisible();
  await expect(page.locator("#status")).toContainText("Analysis complete");
}
test("offline scanner, warning, no outbound requests or private storage", async ({
  extensionContext: context,
  popup,
}) => {
  const requests: string[] = [];
  context.on("request", (request) => {
    if (/^https?:/u.test(request.url())) requests.push(request.url());
  });
  await context.setOffline(true);
  await scan(popup);
  await expect(popup.getByRole("alert")).toBeVisible();
  await expect(popup.locator("#result")).toContainText("What we noticed");
  await expect(popup.getByLabel("URL to check", { exact: true })).toHaveValue(
    "",
  );
  const storage = await popup.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    sync: await chrome.storage.sync.get(null),
    localStorage: { ...localStorage },
  }));
  expect(JSON.stringify(storage)).not.toMatch(
    /private-test-marker|paypa1|password=|https?:\/\//u,
  );
  expect((storage.local[storageKey] as ExtensionState).scans).toEqual([]);
  expect(storage.sync).toEqual({});
  expect(storage.localStorage).toEqual({});
  expect(requests).toEqual([]);
  expect(
    await popup.evaluate(
      () =>
        (globalThis as typeof globalThis & { extensionCspReports: string[] })
          .extensionCspReports,
    ),
  ).toEqual([]);
  await popup.getByRole("button", { name: "Clear result" }).click();
  await expect(popup.locator("#result")).toBeHidden();
});
test("manifest, rejected schemes and safe rendering", async ({ popup }) => {
  const manifest = await popup.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.permissions).toEqual(["activeTab", "storage"]);
  expect(manifest.host_permissions).toBeUndefined();
  expect(manifest.content_scripts).toBeUndefined();
  await popup
    .getByLabel("URL to check", { exact: true })
    .fill("javascript:alert('private-test-marker')");
  await popup.getByRole("button", { name: "Analyze URL" }).click();
  await expect(popup.locator("#status")).toContainText("valid HTTP(S)");
  await expect(popup.locator("#result")).toBeHidden();
  await scan(
    popup,
    "https://example.com/?q=%3Cimg%20src=x%20onerror=alert(1)%3E",
  );
  await expect(
    popup.locator("#result img, #result script, #result a"),
  ).toHaveCount(0);
  const response = await popup.evaluate(() =>
    chrome.runtime.sendMessage({ type: "get", content: "private" }),
  );
  expect(response.ok).toBe(false);
});
test("opt-in summary history, exports, strict imports and cross-page deletion", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const settings = await optionsPage(context, extensionId);
  await settings.getByLabel("Save scan summaries").check();
  await expect(settings.locator("#status")).toContainText("enabled");
  await scan(popup);
  await expect(popup.locator("#status")).toContainText("Summary saved");
  await expect(settings.locator("#count")).toHaveText("1 / 200");
  const persisted = (await settings.evaluate(
    async (key) => (await chrome.storage.local.get(key))[key],
    storageKey,
  )) as ExtensionState;
  expect(persisted.scans).toHaveLength(1);
  expect(JSON.stringify(persisted)).not.toMatch(
    /private-test-marker|paypa1|password=|https?:\/\//u,
  );
  const downloaded = settings.waitForEvent("download");
  await settings.getByRole("button", { name: "Export JSON" }).click();
  const download = await downloaded;
  const data = await readFile((await download.path())!, "utf8");
  expect(JSON.parse(data)).toEqual({ version: 1, scans: persisted.scans });
  const raw = Buffer.from(
    JSON.stringify({
      version: 1,
      scans: [{ ...persisted.scans[0], url: "private" }],
    }),
  );
  await settings.locator("#import").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: raw,
  });
  await expect(settings.locator("#status")).toContainText("Import rejected");
  await expect(settings.locator("#count")).toHaveText("1 / 200");
  await settings
    .getByRole("button", { name: "Clear history", exact: true })
    .click();
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(settings.locator("#count")).toHaveText("0 / 200");
  await settings.locator("#import").setInputFiles({
    name: "summaries.json",
    mimeType: "application/json",
    buffer: Buffer.from(data),
  });
  await expect(settings.locator("#count")).toHaveText("1 / 200");
  await settings.getByRole("button", { name: "Delete summary" }).click();
  await expect(settings.locator("#count")).toHaveText("0 / 200");
  await scan(popup);
  await expect(settings.locator("#count")).toHaveText("1 / 200");
  await settings.getByLabel("Save scan summaries").uncheck();
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(popup.locator("#history-status")).toHaveText(/History off/u);
  await expect(settings.locator("#count")).toHaveText("0 / 200");
  await scan(popup);
  await expect(popup.locator("#status")).toContainText("Nothing was saved");
});
test("settings change warnings and theme; concurrent pages keep both updates", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const settings = await optionsPage(context, extensionId);
  const other = await optionsPage(context, extensionId);
  await Promise.all([
    settings.locator("#theme").selectOption("dark"),
    other.locator("#threshold").selectOption("26"),
  ]);
  await expect(settings.locator("#threshold")).toHaveValue("26");
  await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(popup.locator("html")).toHaveAttribute("data-theme", "dark");
  await scan(popup, "http://example.com:8080/?password=private-test-marker");
  await expect(popup.getByRole("alert")).toBeVisible();
  await settings.getByLabel("Show a warning").uncheck();
  await expect(settings.locator("#status")).toContainText("saved");
  await scan(popup);
  await expect(popup.getByRole("alert")).toHaveCount(0);
  await settings.getByRole("button", { name: "Reset local data" }).click();
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(settings.locator("#theme")).toHaveValue("system");
  await expect(settings.locator("#warning-enabled")).toBeChecked();
});
test("startup retention and corrupt-data reset keep scanning available", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const s = toSummary(
    analyze({ scanType: "url", content: "https://example.com" }),
  );
  s.analyzedAt = new Date(Date.now() - 31 * 86400000).toISOString();
  const state = defaults();
  state.preferences.historyEnabled = true;
  state.scans = [s];
  await popup.evaluate(
    async ({ key, state }) => chrome.storage.local.set({ [key]: state }),
    { key: storageKey, state },
  );
  const settings = await optionsPage(context, extensionId);
  await expect(settings.locator("#count")).toHaveText("0 / 200");
  await expect
    .poll(
      async () =>
        (
          (await popup.evaluate(
            async (key) => (await chrome.storage.local.get(key))[key],
            storageKey,
          )) as ExtensionState
        ).scans.length,
    )
    .toBe(0);
  await popup.evaluate(
    async (key) => chrome.storage.local.set({ [key]: { broken: true } }),
    storageKey,
  );
  await expect(settings.locator("#status")).toContainText(
    "Saved data is invalid",
  );
  await scan(popup);
  await expect(popup.locator("#status")).toContainText("Storage unavailable");
  await settings.getByRole("button", { name: "Reset local data" }).click();
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(settings.locator("#history-enabled")).toBeEnabled();
  await expect(settings.locator("#history-enabled")).not.toBeChecked();
});
test("summary import byte limit checked before reading and queue survives invalid messages", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const settings = await optionsPage(context, extensionId);
  await settings.getByLabel("Save scan summaries").check();
  await settings.locator("#import").setInputFiles({
    name: "large.json",
    mimeType: "application/json",
    buffer: Buffer.alloc(256 * 1024 + 1, 32),
  });
  await expect(settings.locator("#status")).toContainText("at most 256 KB");
  const s = toSummary(
    analyze({ scanType: "url", content: "https://example.com" }),
  );
  const replies = await popup.evaluate(
    async (summary) =>
      Promise.all([
        chrome.runtime.sendMessage({ type: "get", url: "raw" }),
        chrome.runtime.sendMessage({ type: "save", summary }),
        chrome.runtime.sendMessage({
          type: "preferences",
          patch: { theme: "dark" },
        }),
      ]),
    s,
  );
  expect(replies.map((r) => r.ok)).toEqual([false, true, true]);
  await expect(settings.locator("#count")).toHaveText("1 / 200");
  await expect(settings.locator("#theme")).toHaveValue("dark");
});
test("popup and settings accessibility, keyboard focus and narrow layout", async ({
  extensionContext: context,
  extensionId,
  popup,
}, info) => {
  for (const theme of ["light", "dark"] as const) {
    await popup.evaluate(
      async (theme) =>
        chrome.runtime.sendMessage({ type: "preferences", patch: { theme } }),
      theme,
    );
    await expect(popup.locator("html")).toHaveAttribute("data-theme", theme);
    expect(
      (await new AxeBuilder({ page: popup }).analyze()).violations,
    ).toEqual([]);
  }
  await scan(popup);
  expect((await new AxeBuilder({ page: popup }).analyze()).violations).toEqual(
    [],
  );
  await expect(popup.locator("#result-title")).toBeFocused();
  await popup.setViewportSize({ width: 400, height: 760 });
  await popup.screenshot({
    path: info.outputPath("popup-result.png"),
    fullPage: true,
  });
  const settings = await optionsPage(context, extensionId);
  await settings.setViewportSize({ width: 390, height: 844 });
  expect(
    (await new AxeBuilder({ page: settings }).analyze()).violations,
  ).toEqual([]);
  expect(
    await settings.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await settings.screenshot({
    path: info.outputPath("settings-narrow.png"),
    fullPage: true,
  });
});
test("actual toolbar action grants temporary current-tab access", async ({
  extensionContext: context,
  extensionId,
}) => {
  await context.route("https://review-example.test/**", (route) =>
    route.fulfill({
      body: "<title>Test page</title><p>Permission fixture</p>",
      contentType: "text/html",
    }),
  );
  const website = await context.newPage();
  await website.goto("https://review-example.test/?private-test-marker=1");
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await website.bringToFront();
  await popup.getByRole("button", { name: "Use current tab URL" }).click();
  await expect(popup.locator("#status")).toContainText(
    "Open a regular HTTP or HTTPS webpage",
  );
  await expect(popup.getByLabel("URL to check", { exact: true })).toHaveValue(
    "",
  );
  const browserSession = await context.browser()!.newBrowserCDPSession();
  const { targetInfos } = await browserSession.send("Target.getTargets", {
    filter: [{ type: "tab", exclude: false }],
  });
  const targetInfo = targetInfos.find((target) => target.url === website.url());
  expect(targetInfo, JSON.stringify(targetInfos)).toBeDefined();
  await browserSession.send("Extensions.triggerAction", {
    id: extensionId,
    targetId: targetInfo!.targetId,
  });
  // The action grants activeTab on the website. Opening the UI as a test page
  // lets Playwright inspect it even when headless Chromium hides toolbar bubbles.
  await website.bringToFront();
  await popup.waitForLoadState();
  await expect(popup.getByLabel("URL to check", { exact: true })).toHaveValue(
    "",
  );
  await expect(popup.locator("#result")).toBeHidden();
  await popup.getByRole("button", { name: "Use current tab URL" }).click();
  await expect(popup.getByLabel("URL to check", { exact: true })).toHaveValue(
    "https://review-example.test/?private-test-marker=1",
  );
  await expect(popup.locator("#result")).toBeHidden();
  await popup.getByRole("button", { name: "Analyze URL" }).click();
  await expect(popup.locator("#result")).toBeVisible();
  expect(
    JSON.stringify(await popup.evaluate(() => chrome.storage.local.get(null))),
  ).not.toContain("private-test-marker");
});

test("browser restart retains settings and history in a fresh worker", async ({}, info) => {
  const extension = path.resolve("apps/browser-extension/dist");
  const profile = info.outputPath("restart-profile");
  const launch = () =>
    chromium.launchPersistentContext(profile, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    });
  let context = await launch();
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const id = new URL(worker.url()).host;
    const settings = await optionsPage(context, id);
    await settings.getByLabel("Save scan summaries").check();
    await settings.locator("#theme").selectOption("dark");
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await scan(popup);
    await expect(settings.locator("#count")).toHaveText("1 / 200");
    await context.close();
    context = await launch();
    const restored = await optionsPage(context, id);
    await expect(restored.locator("#count")).toHaveText("1 / 200");
    await expect(restored.locator("#theme")).toHaveValue("dark");
    await expect(restored.locator("#history-enabled")).toBeChecked();
    const newPopup = await context.newPage();
    await newPopup.goto(`chrome-extension://${id}/popup.html`);
    await scan(newPopup);
    await expect(restored.locator("#count")).toHaveText("2 / 200");
  } finally {
    await context.close();
  }
});

test("failed local writes are reported while URL analysis remains available", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const settings = await optionsPage(context, extensionId);
  await settings.getByLabel("Save scan summaries").check();
  const worker = context.serviceWorkers()[0]!;
  await worker.evaluate(() => {
    // Inject a quota-like failure only in this disposable test worker.
    chrome.storage.local.set = async () => {
      throw new Error("Simulated storage failure");
    };
  });
  await popup
    .getByLabel("URL to check", { exact: true })
    .fill("https://example.com/?token=private-test-marker");
  await popup.getByRole("button", { name: "Analyze URL" }).click();
  await expect(popup.locator("#result")).toBeVisible();
  await expect(popup.locator("#status")).toContainText(
    "No change was confirmed",
  );
  const saved = (await popup.evaluate(
    async (key) => (await chrome.storage.local.get(key))[key],
    storageKey,
  )) as ExtensionState;
  expect(saved.scans).toEqual([]);
  expect(JSON.stringify(saved)).not.toContain("private-test-marker");
});

test("signed update import and restore change future URL scores and block replays", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const settings = await optionsPage(context, extensionId);
  await settings.locator("#rule-file").setInputFiles({
    name: "rules.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(signedRules)),
  });
  await expect(settings.locator("#rules-status")).toContainText(
    "Verified rule update installed",
  );
  await expect(settings.locator("#rules-info")).toContainText("Pack 1.0.1");
  await context.setOffline(true);
  await scan(popup, "http://example.com?marker=private-phase7");
  await expect(popup.locator("#result-title")).toContainText("6/100");
  await expect(popup.locator("#result")).toContainText("Rule pack 1.0.1");
  await settings.locator("#guidance-language").selectOption("gu");
  await expect(settings.locator("#status")).toContainText(
    "Guidance language saved",
  );
  await scan(popup, "http://example.com");
  await expect(
    popup.getByRole("heading", { name: "ઓફલાઇન સુરક્ષા માર્ગદર્શન" }),
  ).toBeVisible();
  await popup.screenshot({
    path: test.info().outputPath("gujarati-guidance.png"),
    fullPage: true,
  });
  await settings
    .getByRole("button", { name: "Restore bundled rules", exact: true })
    .click();
  await expect(settings.locator("#rules-status")).toContainText(
    "Older releases remain blocked",
  );
  await settings.locator("#rule-file").setInputFiles({
    name: "rules.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(signedRules)),
  });
  await expect(settings.locator("#rules-status")).toContainText("rejected");
  await scan(popup, "http://example.com");
  await expect(popup.locator("#result-title")).toContainText("5/100");
  expect(
    JSON.stringify(await popup.evaluate(() => chrome.storage.local.get(null))),
  ).not.toContain("private-phase7");
});

test("invalid and oversized rule files keep defaults; reset clears rule metadata", async ({
  extensionContext: context,
  extensionId,
  popup,
}) => {
  const settings = await optionsPage(context, extensionId);
  await settings.locator("#rule-file").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...signedRules, sha256: "0".repeat(64) }),
    ),
  });
  await expect(settings.locator("#rules-status")).toContainText("rejected");
  await settings.locator("#rule-file").setInputFiles({
    name: "big.json",
    mimeType: "application/json",
    buffer: Buffer.alloc(128 * 1024 + 1, 32),
  });
  await expect(settings.locator("#rules-status")).toContainText("128 KiB");
  await settings.locator("#rule-file").setInputFiles({
    name: "rules.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(signedRules)),
  });
  await expect(settings.locator("#rules-info")).toContainText("Pack 1.0.1");
  await settings
    .getByRole("button", { name: "Reset local data", exact: true })
    .click();
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(settings.locator("#rules-info")).toContainText("sequence 0");
  await scan(popup, "http://example.com");
  await expect(popup.locator("#result-title")).toContainText("5/100");
});
