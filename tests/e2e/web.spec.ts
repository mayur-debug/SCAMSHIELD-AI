import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { qrImage, pdfDocument } from "./fixtures";
const appPath = (route: string) =>
  (process.env.SCAMSHIELD_BASE_PATH ?? "") + route;

test("text scanners use the engine and keep history off by default", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:4173"))
      external.push(request.url());
  });
  await page.goto(appPath("/scan/message/"));
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Urgent. Share your OTP. Send your password. PRIVATE_SENTINEL");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis result" }),
  ).toBeVisible();
  await expect(
    page.getByText("Very high risk indicators", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Message content", { exact: true })).toHaveValue(
    "",
  );
  expect(
    await page.evaluate(() => localStorage.getItem("scamshield-history-v1")),
  ).toBeNull();
  await page.goto(appPath("/scan/url/"));
  await page
    .getByLabel("Website URL", { exact: true })
    .fill("https://paypa1.example/?password=PRIVATE_SENTINEL");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("url brand lookalike", { exact: true }),
  ).toBeVisible();
  await page.goto(appPath("/scan/email/"));
  await page
    .getByLabel("Email content", { exact: true })
    .fill("Open the attachment.");
  await page
    .getByLabel("Sender mailbox", { exact: false })
    .fill("team@example.com");
  await page
    .getByLabel("Reply-to mailbox", { exact: false })
    .fill("other@example.com");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("email reply mismatch", { exact: true }),
  ).toBeVisible();
  await page.goto(appPath("/scan/job-offer/"));
  await page
    .getByLabel("Offer details", { exact: true })
    .fill("Guaranteed selection. Pay the registration fee immediately.");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(page.getByText("job fee", { exact: true })).toBeVisible();
  expect(external).toEqual([]);
});

test("history consent, exports, validated imports, deletion and analytics", async ({
  page,
}) => {
  await page.goto(appPath("/privacy/"));
  await page.getByLabel("Save future scan summaries").check();
  await expect(page.getByText("Privacy preferences updated.")).toBeVisible();
  await page.goto(appPath("/scan/message/"));
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share OTP. Send your password. PRIVATE_SENTINEL");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("Analysis complete. Summary saved to local history."),
  ).toBeVisible();
  const raw = await page.evaluate(() =>
    localStorage.getItem("scamshield-history-v1"),
  );
  expect(raw).not.toContain("PRIVATE_SENTINEL");
  expect(raw).not.toContain("explanation");
  await page.goto(appPath("/history/"));
  await expect(page.getByRole("button", { name: /^Delete scan / })).toHaveCount(
    1,
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("scamshield-history.json");
  await page.getByLabel("History JSON file").setInputFiles({
    name: "malicious.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":1,"scans":[{"rawContent":"secret"}]}'),
  });
  await expect(page.getByText(/Import rejected\./)).toBeVisible();
  await page
    .getByRole("button", { name: "Clear history", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm clear history", exact: true })
    .click();
  const data = JSON.parse(raw ?? "{}") as { scans: unknown[] };
  await page.getByLabel("History JSON file").setInputFiles({
    name: "history.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, scans: data.scans })),
  });
  await expect(page.getByRole("button", { name: /^Delete scan / })).toHaveCount(
    1,
  );
  await page.goto(appPath("/analytics/"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(
    page.getByRole("heading", { name: "Personal analytics" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("heading", { name: "Saved scans" })
      .locator("..")
      .getByText("1", { exact: true }),
  ).toBeVisible();
  await page.goto(appPath("/history/"));
  await page.getByRole("button", { name: /^Delete scan / }).click();
  await expect(
    page.getByText("No saved scans.", { exact: true }),
  ).toBeVisible();
});

test("QR and PDF processing extract local content and reject malformed files", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:4173"))
      external.push(request.url());
  });
  await page.goto(appPath("/scan/qr/"));
  await page.getByLabel("QR code image", { exact: true }).setInputFiles({
    name: "payment.png",
    mimeType: "image/png",
    buffer: await qrImage(
      "upi://pay?pa=example%40bank&pn=Example&am=500&cu=INR",
    ),
  });
  await expect(page.getByLabel("Extracted content")).toHaveValue(/upi:\/\/pay/);
  await expect(page.getByText("example@bank", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Analyze extracted content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis result" }),
  ).toBeVisible();
  await page.goto(appPath("/scan/pdf/"));
  await page.getByLabel("PDF document", { exact: true }).setInputFiles({
    name: "offer.pdf",
    mimeType: "application/pdf",
    buffer: pdfDocument(
      "Guaranteed selection. Pay the registration fee.",
      "http://192.0.2.1",
    ),
  });
  await expect(page.getByLabel("Extracted content")).toHaveValue(
    /Guaranteed selection/,
  );
  await page.getByLabel("Check extracted text as").selectOption("job-offer");
  await page
    .getByRole("button", { name: "Analyze extracted content", exact: true })
    .click();
  await expect(page.getByText("job fee", { exact: true })).toBeVisible();
  await expect(page.getByText("url ip host", { exact: true })).toBeVisible();
  await page.getByLabel("PDF document", { exact: true }).setInputFiles({
    name: "bad.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  });
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "valid file signature",
  );
  expect(external).toEqual([]);
});

test("English screenshot OCR uses local assets and no database", async ({
  page,
  context,
}) => {
  const fixture = await context.newPage();
  await fixture.setContent(
    '<div style="background:white;color:black;padding:40px;font:38px Arial;width:700px">Urgent. Share your OTP immediately.</div>',
  );
  const screenshot = await fixture.locator("div").screenshot();
  await fixture.close();
  const external: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:4173"))
      external.push(request.url());
  });
  await page.goto(appPath("/scan/screenshot/"));
  await page.getByLabel("Screenshot image", { exact: true }).setInputFiles({
    name: "screenshot.png",
    mimeType: "image/png",
    buffer: screenshot,
  });
  await expect(page.getByLabel("Extracted content")).toHaveValue(/OTP/i, {
    timeout: 100000,
  });
  await expect(page.getByText(/OCR confidence/)).toBeVisible();
  await page
    .getByRole("button", { name: "Analyze extracted content", exact: true })
    .click();
  await expect(
    page.getByText("text otp request", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(async () => (await indexedDB.databases()).length),
  ).toBe(0);
  expect(external).toEqual([]);
});

test("production cache supports offline routes, file tools and clear-all data", async ({
  page,
  context,
}) => {
  const fixture = await context.newPage();
  await fixture.setContent(
    '<div style="background:white;color:black;padding:40px;font:38px Arial;width:700px">Share your OTP immediately.</div>',
  );
  const screenshot = await fixture.locator("div").screenshot();
  await fixture.close();
  await page.goto(appPath("/privacy/"));
  await expect(
    page.getByText("Offline app ready", { exact: true }),
  ).toBeVisible({ timeout: 100000 });
  await page
    .getByRole("button", { name: /Prepare file tools offline/ })
    .click();
  await expect(
    page.getByText("Offline file tools ready", { exact: true }),
  ).toBeVisible({ timeout: 100000 });
  await context.setOffline(true);
  await page.goto(appPath("/scan/message/"));
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share your OTP");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("text otp request", { exact: true }),
  ).toBeVisible();
  await page.goto(appPath("/scan/qr/"));
  await page.getByLabel("QR code image", { exact: true }).setInputFiles({
    name: "link.png",
    mimeType: "image/png",
    buffer: await qrImage("https://paypa1.example"),
  });
  await expect(page.getByLabel("Extracted content")).toHaveValue(
    "https://paypa1.example",
  );
  await page.goto(appPath("/scan/pdf/"));
  await page.getByLabel("PDF document", { exact: true }).setInputFiles({
    name: "offer.pdf",
    mimeType: "application/pdf",
    buffer: pdfDocument("Guaranteed selection. Pay the registration fee."),
  });
  await expect(page.getByLabel("Extracted content")).toHaveValue(
    /Guaranteed selection/,
  );
  await page.goto(appPath("/scan/screenshot/"));
  await page.getByLabel("Screenshot image", { exact: true }).setInputFiles({
    name: "offline.png",
    mimeType: "image/png",
    buffer: screenshot,
  });
  await expect(page.getByLabel("Extracted content")).toHaveValue(/OTP/i, {
    timeout: 100000,
  });
  await page.goto(appPath("/privacy/"));
  await page
    .getByRole("button", { name: "Clear all application data", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Confirm delete application data",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Application data cleared.", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
  expect(
    await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistrations()).length,
    ),
  ).toBe(0);
});

test("keyboard access, responsive layout and automated accessibility checks", async ({
  page,
}) => {
  await page.goto(appPath("/scan/message/"));
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  for (const theme of ["dark", "light"]) {
    await page.getByLabel("Color theme").selectOption(theme);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: "Message analyzer" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/mobile-scanner.png",
    fullPage: true,
  });
});

test("two tabs serialize history writes and clear in-memory content together", async ({
  page,
  context,
}) => {
  await page.goto(appPath("/privacy/"));
  await page.getByLabel("Save future scan summaries").check();
  await expect(page.getByText("Privacy preferences updated.")).toBeVisible();
  await page.goto(appPath("/scan/message/"));
  const other = await context.newPage();
  await other.goto(appPath("/scan/message/"));
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share OTP. FIRST_PRIVATE");
  await other
    .getByLabel("Message content", { exact: true })
    .fill("Send your password. SECOND_PRIVATE");
  await Promise.all([
    page.getByRole("button", { name: "Analyze content", exact: true }).click(),
    other.getByRole("button", { name: "Analyze content", exact: true }).click(),
  ]);
  await expect(
    page.getByText("Analysis complete. Summary saved to local history."),
  ).toBeVisible();
  await expect(
    other.getByText("Analysis complete. Summary saved to local history."),
  ).toBeVisible();
  await expect
    .poll(async () =>
      Promise.all(
        [page, other].map((tab) =>
          tab.evaluate(
            () =>
              JSON.parse(localStorage.getItem("scamshield-history-v1") ?? "{}")
                .scans?.length,
          ),
        ),
      ),
    )
    .toEqual([2, 2]);
  await other
    .getByLabel("Message content", { exact: true })
    .fill("UNSAVED_PRIVATE");
  await page.goto(appPath("/privacy/"));
  await expect(
    page.getByText("Offline app ready", { exact: true }),
  ).toBeVisible({ timeout: 100000 });
  await page
    .getByRole("button", { name: "Clear all application data", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Confirm delete application data",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Application data cleared.", { exact: true }),
  ).toBeVisible();
  await expect(
    other.getByLabel("Message content", { exact: true }),
  ).toHaveValue("");
  await expect(
    other.getByRole("heading", { name: "Analysis result" }),
  ).toHaveCount(0);
});

test("storage failure rolls back consent and preserves local scanning", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "scamshield-history-v1")
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await page.goto(appPath("/privacy/"));
  await page.getByLabel("Save future scan summaries").click();
  await expect(page.getByText(/History could not be updated\./)).toBeVisible();
  await expect(page.getByLabel("Save future scan summaries")).not.toBeChecked();
  await page.goto(appPath("/scan/message/"));
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share your OTP.");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("text otp request", { exact: true }),
  ).toBeVisible();
});

test("file cancellation returns control without a stale result", async ({
  page,
}) => {
  await page.goto(appPath("/scan/screenshot/"));
  await page.getByLabel("Screenshot image", { exact: true }).setInputFiles({
    name: "cancel.png",
    mimeType: "image/png",
    buffer: await qrImage("https://example.com"),
  });
  await page
    .getByRole("button", { name: "Cancel processing", exact: true })
    .click();
  await expect(
    page.getByText("Processing cancelled.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Analysis result" }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Screenshot image", { exact: true }),
  ).toBeEnabled();
});
test("install metadata and populated result accessibility are valid", async ({
  page,
  context,
}) => {
  await page.goto(appPath("/scan/message/"));
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share your OTP. Send your password.");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis result" }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const manifest = await page.request.get(appPath("/manifest.webmanifest"));
  const data = (await manifest.json()) as {
    start_url: string;
    scope: string;
    icons: Array<{ src: string }>;
  };
  expect(data.start_url).toBe(appPath("/dashboard/"));
  expect(data.scope).toBe(appPath("/"));
  for (const icon of data.icons)
    expect((await page.request.get(icon.src)).ok()).toBe(true);
  const client = await context.newCDPSession(page);
  expect((await client.send("Page.getAppManifest")).errors).toEqual([]);
  await page.screenshot({
    path: "test-results/desktop-result.png",
    fullPage: true,
  });
});

test("opening the landing page prunes expired summaries", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "scamshield-history-v1",
      JSON.stringify({
        version: 1,
        enabled: true,
        retentionDays: 7,
        scans: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            scanType: "message",
            score: 0,
            category: "low",
            indicatorIds: [],
            analyzedAt: new Date(Date.now() - 8 * 86400000).toISOString(),
            engineVersion: "0.2.0",
            method: "rules",
          },
        ],
      }),
    );
  });
  await page.goto(appPath("/"));
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("scamshield-history-v1") ?? "{}")
            .scans.length,
      ),
    )
    .toBe(0);
});
