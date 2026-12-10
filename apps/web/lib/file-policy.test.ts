import { describe, expect, it } from "vitest";
import {
  imageDimensions,
  validateFileSize,
  validateImage,
  validatePdf,
} from "./file-policy";
import { inspectQr } from "./qr-payload";
function png(width: number, height: number) {
  const data = new Uint8Array(24);
  data.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  data.set([73, 72, 68, 82], 12);
  const view = new DataView(data.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return data;
}
describe("bounded file policies", () => {
  it("reads image dimensions before decoding", () => {
    expect(imageDimensions(png(100, 50))).toEqual({
      width: 100,
      height: 50,
      type: "image/png",
    });
    expect(() => imageDimensions(png(4000, 4000))).toThrow();
    expect(() => imageDimensions(png(0, 10))).toThrow();
    expect(() => imageDimensions(new Uint8Array([1, 2, 3]))).toThrow();
  });
  it("rejects empty and oversized files", () => {
    expect(() => validateFileSize({ size: 0 })).toThrow();
    expect(() => validateFileSize({ size: 5 * 1024 * 1024 + 1 })).toThrow();
  });
  it("checks declared image types and PDF signatures", async () => {
    await expect(
      validateImage(
        new File([png(20, 20)], "fake.jpg", { type: "image/jpeg" }),
      ),
    ).rejects.toThrow();
    await expect(
      validatePdf(new File(["hello"], "fake.pdf", { type: "application/pdf" })),
    ).rejects.toThrow();
  });
});
describe("inert QR payload inspection", () => {
  it("exposes payment fields without launching a transaction", () => {
    const payload = inspectQr(
      "upi://pay?pa=example%40bank&pn=Example&am=500&cu=INR",
    );
    expect(payload.kind).toBe("payment");
    expect(payload.fields).toContainEqual(["Payee address", "example@bank"]);
    expect(payload.limitations.length).toBeGreaterThan(0);
  });
  it("treats executable schemes as plain text", () => {
    expect(inspectQr("javascript:alert(1)").kind).toBe("text");
    expect(inspectQr("https://example.com").kind).toBe("url");
    expect(() => inspectQr("upi://unsupported")).toThrow();
    expect(() => inspectQr("x".repeat(8193))).toThrow();
  });
});
