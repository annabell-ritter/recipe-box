/**
 * Browser-side image preparation, shared by the recipe import and the recipe
 * photo upload.
 *
 * Shrinks a photo so its longest side is at most maxSide and re-encodes it as
 * JPEG. This keeps phone photos well under the upload limit and drops their
 * metadata (such as the location). Non-images (PDFs) are returned as they
 * are. Transparent areas are painted white, since JPEG has no transparency.
 * If the browser cannot decode or draw the image, the original file is used;
 * for recipe photos the server strips the metadata again in any case.
 */
export async function prepareImageForUpload(file: File, maxSide: number): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    // "from-image" draws the photo upright, so the orientation survives
    // even though the orientation tag itself is dropped.
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob) return file;
    return new File([blob], "photo.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
