/**
 * The drawing half of shrinkImage(): the photo on a canvas no longer than `maxSide`, encoded again. Null when this
 * browser can't decode or encode it. Read it through shrinkImage(), which decides what goes up instead.
 */
export async function drawSmaller(
  file: File,
  maxSide: number,
  format: "auto" | "jpeg",
): Promise<{ blob: Blob; ext: string; scaled: boolean } | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return null;
  }
  if (format === "jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  let blob = format === "jpeg" ? null : await encode("image/webp");
  let ext = "webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await encode("image/jpeg");
    ext = "jpg";
  }
  return blob && { blob, ext, scaled: scale < 1 };
}
