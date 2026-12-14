import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import sample from "../../resources/test-vectors/signed-rules.v1.json";
const app = (route: string) => (process.env.SCAMSHIELD_BASE_PATH ?? "") + route;
const signedFile = {
  name: "demo.rules.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(sample)),
};

test("Hindi/Gujarati scans and fixed guidance work offline without storing input", async ({
  page,
  context,
}) => {
  await page.goto(app("/privacy/"));
  await expect(
    page.getByText("Offline app ready", { exact: true }),
  ).toBeVisible();
  await page.goto(app("/scan/message/"));
  await context.setOffline(true);
  await page
    .getByLabel("Message content", { exact: true })
    .fill("ओटीपी तुरंत भेजें। PRIVATE_PHASE7");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("Moderate risk indicators", { exact: true }),
  ).toBeVisible();
  await page.locator("#guidance-language").selectOption("hi");
  await expect(
    page.getByRole("heading", { name: "ऑफलाइन सुरक्षा मार्गदर्शन" }),
  ).toBeVisible();
  await page.locator("#guidance-language").selectOption("gu");
  await expect(
    page.getByRole("heading", { name: "ઓફલાઇન સુરક્ષા માર્ગદર્શન" }),
  ).toBeVisible();
  await page
    .getByLabel("Message content", { exact: true })
    .fill("યુપીઆઈ પિન જણાવો.");
  await page
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(
    page.getByText("text bank request", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage })),
  ).not.toMatch(/PRIVATE_PHASE7|યુપીઆઈ|ओटीपी/u);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath("gujarati-guidance.png"),
    fullPage: true,
  });
});

test("signed rule import changes future scores, rejects tampering/replays and safely restores", async ({
  page,
  context,
}) => {
  await page.goto(app("/privacy/"));
  await page.locator("#rule-file").setInputFiles(signedFile);
  await expect(
    page.getByText(
      "Verified rule pack 1.0.1 installed. Future scans will use it.",
    ),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(/Verified local update active\. Pack 1\.0\.1/u),
  ).toBeVisible();
  const other = await context.newPage();
  await other.goto(app("/scan/url/"));
  await context.setOffline(true);
  await other
    .getByLabel("Website URL", { exact: true })
    .fill("http://example.com/?marker=PRIVATE_PHASE7");
  await other
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(other.locator(".risk-score strong")).toContainText("6");
  await expect(
    other.getByText("Rule pack 1.0.1", { exact: true }),
  ).toBeVisible();
  await page.locator("#rule-file").setInputFiles({
    ...signedFile,
    buffer: Buffer.from(
      JSON.stringify({
        ...sample,
        signature: Buffer.alloc(64).toString("base64"),
      }),
    ),
  });
  await expect(page.getByText(/Rule import rejected/u)).toBeVisible();
  await page
    .getByRole("button", { name: "Restore bundled rules", exact: true })
    .click();
  await expect(
    page.getByText(
      "Bundled rules restored. Older signed releases remain blocked.",
    ),
  ).toBeVisible();
  await page.locator("#rule-file").setInputFiles(signedFile);
  await expect(page.getByText(/Rule import rejected/u)).toBeVisible();
  await other
    .getByLabel("Website URL", { exact: true })
    .fill("http://example.com");
  await other
    .getByRole("button", { name: "Analyze content", exact: true })
    .click();
  await expect(other.locator(".risk-score strong")).toContainText("5");
  await expect(
    other.getByText("Rule pack 1.0.0", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage })),
  ).not.toContain("PRIVATE_PHASE7");
});

test("rule import checks bytes and clear-all removes language and signed metadata", async ({
  page,
}) => {
  await page.goto(app("/privacy/"));
  await page
    .locator("#rule-file")
    .setInputFiles({ ...signedFile, buffer: Buffer.alloc(128 * 1024 + 1, 32) });
  await expect(
    page.getByText("Rule files must be at most 128 KiB."),
  ).toBeVisible();
  await page.locator("#rule-file").setInputFiles(signedFile);
  await expect(
    page.getByText(/Verified rule pack 1\.0\.1 installed/u),
  ).toBeVisible();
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
    await page.evaluate(() =>
      localStorage.getItem("scamshield-rule-updates-v1"),
    ),
  ).toBeNull();
});
