/**
 * Detects a file's real type from its first bytes. The browser's file name
 * and declared type are not trusted. Used by the recipe import and the
 * recipe photo upload.
 */
export type DetectedFileType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export function detectFileType(bytes: Uint8Array): DetectedFileType | null {
  const startsWith = (sig: number[], offset = 0) =>
    sig.every((byte, i) => bytes[offset + i] === byte);
  const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(ascii("RIFF")) && startsWith(ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(ascii("%PDF-"))) return "application/pdf";
  return null;
}
