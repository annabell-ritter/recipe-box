import "server-only";
import sharp from "sharp";
import { PHOTO_MAX_SIDE } from "@/lib/photo-limits";

/**
 * Server-side clean-up of an uploaded photo: a recipe photo before it is
 * stored, and a recipe import photo before it is sent to the AI model.
 *
 * The photo is decoded and written out again as a new JPEG. sharp copies no
 * metadata into the new file unless asked to (no EXIF, GPS location, camera
 * details, XMP, IPTC or ICC profile), so whatever the browser sent, the
 * stored photo carries none of it. This runs even when the browser already
 * re-encoded the photo, because a direct request can skip the browser step.
 */

// Refuses images with absurd pixel counts (decompression bombs) before
// decoding them. 40 megapixels covers any phone camera.
const MAX_INPUT_PIXELS = 40_000_000;

export class UnreadablePhotoError extends Error {
  constructor() {
    super("The photo could not be read.");
    this.name = "UnreadablePhotoError";
  }
}

export async function stripAndResizePhoto(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const output = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
      // Turn the pixels upright using the orientation tag, since the tag
      // itself is removed below.
      .rotate()
      .resize({
        width: PHOTO_MAX_SIDE,
        height: PHOTO_MAX_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85 })
      .toBuffer();
    return new Uint8Array(output);
  } catch {
    throw new UnreadablePhotoError();
  }
}
