/**
 * Recipe photo limits shared by the edit form (browser) and the server.
 * Plain constants only, so both sides can import them. The server checks
 * are what count; the browser uses them to guide the user.
 */

/** Most photos one recipe can have (also a database check constraint). */
export const PHOTO_MAX_PER_RECIPE = 5;

/** Largest upload the server accepts, in MB (under Vercel's 4.5 MB body limit). */
export const PHOTO_MAX_MB = 4;
export const PHOTO_MAX_BYTES = PHOTO_MAX_MB * 1024 * 1024;

/** Photos are stored with their longest side at most this many pixels. */
export const PHOTO_MAX_SIDE = 2000;

/**
 * What the file picker offers. HEIC is left out on purpose: when a page does
 * not list it, iPhones convert HEIC photos to JPEG themselves before handing
 * them over (the same as the recipe import). The server cannot read HEIC.
 */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

export const PHOTO_TOO_LARGE_MESSAGE = `This photo is too large. Please use a photo under ${PHOTO_MAX_MB} MB.`;
export const PHOTO_WRONG_TYPE_MESSAGE = "This file type is not supported. Please use a JPG, PNG or WebP photo.";
export const PHOTO_LIMIT_MESSAGE = `A recipe can have at most ${PHOTO_MAX_PER_RECIPE} photos.`;
