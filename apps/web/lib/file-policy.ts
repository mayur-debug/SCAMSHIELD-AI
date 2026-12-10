export const fileLimits = {
  bytes: 5 * 1024 * 1024,
  pixels: 8_000_000,
  dimension: 4096,
  pages: 20,
  text: 20000,
};
export function validateFileSize(file: { size: number }) {
  if (
    !Number.isSafeInteger(file.size) ||
    file.size <= 0 ||
    file.size > fileLimits.bytes
  )
    throw new Error("Select a nonempty file of at most 5 MB.");
}
export function imageDimensions(bytes: Uint8Array): {
  width: number;
  height: number;
  type: "image/png" | "image/jpeg";
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0,
    height = 0;
  let type: "image/png" | "image/jpeg";
  if (
    bytes.length >= 24 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every(
      (byte, index) => bytes[index] === byte,
    ) &&
    String.fromCharCode(...bytes.slice(12, 16)) === "IHDR"
  ) {
    width = view.getUint32(16);
    height = view.getUint32(20);
    type = "image/png";
  } else if (bytes[0] === 255 && bytes[1] === 216) {
    type = "image/jpeg";
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 255) break;
      const marker = bytes[offset + 1] ?? 0;
      if (marker === 255) {
        offset++;
        continue;
      }
      if (marker === 217 || marker === 218) break;
      const length = view.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length) break;
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
        ].includes(marker) &&
        length >= 7
      ) {
        height = view.getUint16(offset + 5);
        width = view.getUint16(offset + 7);
        break;
      }
      offset += 2 + length;
    }
  } else
    throw new Error(
      "Only PNG and JPEG images are supported. The file signature must match.",
    );
  if (
    !width ||
    !height ||
    width > fileLimits.dimension ||
    height > fileLimits.dimension ||
    width * height > fileLimits.pixels
  ) {
    throw new Error(
      "Image dimensions are unsupported or exceed 4096 px per side or 8 megapixels.",
    );
  }
  return { width, height, type };
}
export async function validateImage(file: File) {
  validateFileSize(file);
  const dimensions = imageDimensions(
    new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer()),
  );
  if (file.type && file.type !== dimensions.type)
    throw new Error("The image MIME type and file signature disagree.");
  return dimensions;
}
export async function validatePdf(file: File) {
  validateFileSize(file);
  const magic = new TextDecoder("ascii").decode(
    await file.slice(0, 5).arrayBuffer(),
  );
  if (magic !== "%PDF-" || (file.type && file.type !== "application/pdf"))
    throw new Error("Select a PDF with a valid file signature.");
}
