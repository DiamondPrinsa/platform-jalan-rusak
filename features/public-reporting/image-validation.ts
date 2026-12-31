import { MAX_IMAGE_BYTES } from "./public-limits";
export { MAX_REPORT_IMAGES, MAX_IMAGE_BYTES } from "./public-limits";
export const MAX_IMAGE_DIMENSION = 6000;

export interface ImageMetadata {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
  sizeBytes: number;
}

export function inspectImage(bytes: Uint8Array): ImageMetadata | null {
  if (bytes.byteLength < 12 || bytes.byteLength > MAX_IMAGE_BYTES) return null;
  let mimeType: ImageMetadata["mimeType"] | null = null;
  let width = 0;
  let height = 0;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    mimeType = "image/jpeg";
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1];
      const length = (bytes[offset + 2] ?? 0) * 256 + (bytes[offset + 3] ?? 0);
      if (!length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker ?? 0)) {
        height = (bytes[offset + 5] ?? 0) * 256 + (bytes[offset + 6] ?? 0);
        width = (bytes[offset + 7] ?? 0) * 256 + (bytes[offset + 8] ?? 0);
        break;
      }
      offset += length + 2;
    }
  } else if (bytes.length >= 24 && bytes[0] === 0x89 && String.fromCharCode(...bytes.slice(1, 4)) === "PNG" && bytes[12] === 0x49 && bytes[13] === 0x48) {
    mimeType = "image/png";
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = view.getUint32(16);
    height = view.getUint32(20);
  } else if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    mimeType = "image/webp";
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === "VP8X") {
      width = 1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16);
      height = 1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16);
    } else if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      width = ((bytes[27] ?? 0) * 256 + (bytes[26] ?? 0)) & 0x3fff;
      height = ((bytes[29] ?? 0) * 256 + (bytes[28] ?? 0)) & 0x3fff;
    } else if (chunk === "VP8L" && bytes[20] === 0x2f) {
      width = 1 + ((bytes[21] ?? 0) | (((bytes[22] ?? 0) & 0x3f) << 8));
      height = 1 + (((bytes[22] ?? 0) & 0xc0) >> 6) + ((bytes[23] ?? 0) << 2) + (((bytes[24] ?? 0) & 0x0f) << 10);
    }
  }
  if (!mimeType || !width || !height || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) return null;
  return { mimeType, width, height, sizeBytes: bytes.byteLength };
}
