import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const appPath = (route: string) =>
  (process.env.SCAMSHIELD_BASE_PATH ?? "") + route;

test("local URL and SMS models work offline without changing rule scores or storing content", async ({
  page,
  context,
}) => {
  const external: string[] = [];
  const privateRequests: string[] = [];
  page.on("request", (request) => {
    if (
      /^https?:/u.test(request.url()) &&
      !request.url().startsWith("http://127.0.0.1:4173")
    )
      external.push(request.url());
    if (
      request.url().includes("PRIVATE_SENTINEL") ||
      request.postData()?.includes("PRIVATE_SENTINEL")
    )
      privateRequests.push(request.url());
  });
  await page.goto(appPath("/privacy/"));
  await expect(
    page.getByText("Offline app ready", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Save future scan summaries").check();
  await page
    .getByRole("button", { name: /^Prepare ML assets offline/u })
    .click();
  await expect(
    page.getByText("Offline ML assets ready", { exact: true }),
  ).toBeVisible({ timeout: 120000 });
  await context.setOffline(true);
  await page.goto(appPath("/scan/url/"));
  await page.getByLabel("Add local ML assessment", { exact: true }).check();
  await page
    .getByLabel("Website URL", { exact: true })
    .fill("http://example.com/PRIVATE_SENTINEL");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Local ML assessment" }),
  ).toBeVisible();
  const pendingDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export result", exact: true })
    .click();
  const download = await pendingDownload;
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.method).toBe("hybrid");
  expect(exported.score).toBe(5);
  expect(exported.modelVersion).toBe("0.5.0");
  expect(exported.modelAssessment.task).toBe("url-phishing");
  expect(JSON.stringify(exported)).not.toContain("PRIVATE_SENTINEL");
  const history = JSON.parse(
    (await page.evaluate(() => localStorage.getItem("scamshield-history-v1")))!,
  );
  expect(history.scans[0].method).toBe("hybrid");
  expect(history.scans[0].modelVersion).toBe("0.5.0");
  expect(JSON.stringify(history)).not.toContain("PRIVATE_SENTINEL");
  expect(JSON.stringify(history)).not.toContain("modelAssessment");
  await page.goto(appPath("/scan/message/"));
  await page.getByLabel("Add local ML assessment", { exact: true }).check();
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share your OTP now");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Local ML assessment" }),
  ).toBeVisible();
  await expect(page.locator(".risk-score strong")).toContainText("40");
  expect(external).toEqual([]);
  expect(privateRequests).toEqual([]);
  await context.setOffline(false);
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
  expect(
    await page.evaluate(async () =>
      (await caches.keys()).filter((key) => key.startsWith("scamshield-")),
    ),
  ).toEqual([]);
});

test("corrupt model assets fall back to explained rules-only results", async ({
  page,
}) => {
  await page.route("**/models/url-phishing.onnx", (route) =>
    route.fulfill({
      status: 200,
      body: Buffer.from("invalid model"),
      contentType: "application/octet-stream",
    }),
  );
  await page.goto(appPath("/scan/url/"));
  await page.getByLabel("Add local ML assessment", { exact: true }).check();
  await page
    .getByLabel("Website URL", { exact: true })
    .fill("http://example.com");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis result", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Local ML assessment" }),
  ).toHaveCount(0);
  await expect(page.locator(".risk-score strong")).toContainText("5");
  await page
    .getByText("Analysis limitations and metadata", { exact: true })
    .click();
  await expect(
    page.getByText(
      "The local model was unavailable. Rules-only analysis was used.",
      { exact: true },
    ),
  ).toBeVisible();
});

test("clearing a pending ML scan prevents a late result and leaves rules usable", async ({
  page,
}) => {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/models/sms-spam.onnx", async (route) => {
    await gate;
    await route.abort().catch(() => {});
  });
  await page.goto(appPath("/scan/message/"));
  await page.getByLabel("Add local ML assessment", { exact: true }).check();
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share your OTP PRIVATE_SENTINEL");
  const requested = page.waitForRequest("**/models/sms-spam.onnx");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await requested;
  await page
    .getByRole("button", { name: "Clear inputs and result", exact: true })
    .click();
  release!();
  await expect(
    page.getByRole("heading", { name: "Analysis result", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Add local ML assessment", { exact: true }),
  ).not.toBeChecked();
  await page
    .getByLabel("Message content", { exact: true })
    .fill("Share your OTP now");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Analysis result", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Local ML assessment" }),
  ).toHaveCount(0);
});
