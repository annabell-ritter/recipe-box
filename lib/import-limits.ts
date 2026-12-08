/**
 * Recipe import limits shared by the import page (browser) and the server
 * action. Plain constants only, so both sides can import them. The server
 * checks are what count; the browser uses them to guide the user.
 */

/** Largest file the server accepts, in MB (stays under Vercel's 4.5 MB body limit). */
export const IMPORT_MAX_MB = 4;
export const IMPORT_MAX_BYTES = IMPORT_MAX_MB * 1024 * 1024;

/** File types the import accepts. */
export const IMPORT_ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type ImportFileType = (typeof IMPORT_ACCEPTED_TYPES)[number];

/** Photos are shrunk in the browser so their longest side is at most this. */
export const IMPORT_IMAGE_MAX_SIDE = 2000;

/** Messages shown both by the browser and the server checks. */
export const IMPORT_NO_FILE_MESSAGE = "Please choose a photo or PDF of a recipe.";
export const IMPORT_TOO_LARGE_MESSAGE = `This file is too large. Please use a file under ${IMPORT_MAX_MB} MB.`;
