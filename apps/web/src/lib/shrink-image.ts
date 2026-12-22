import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "@repo/schemas";

/** The side of the square an image is shrunk to: sharp at the largest size shown, and small. */
const SIDE = 256;

export type ShrunkImage = { contentType: (typeof AVATAR_TYPES)[number]; data: string };

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The image a person chose, cropped to a square at its centre and shrunk to 256 px, as WebP (JPEG
 * where the browser cannot write it), in base64 for the API. Throws when the file is not an image
 * the browser reads, or is still too big.
 */
export async function shrinkImage(file: Blob): Promise<ShrunkImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = SIDE;
    canvas.height = SIDE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      SIDE,
      SIDE,
    );
    for (const contentType of ["image/webp", "image/jpeg"] as const) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, contentType, 0.9),
      );
      // A browser that cannot write WebP gives a PNG: the type it gives is the one to send.
      if (blob?.type === contentType && blob.size <= AVATAR_MAX_BYTES) {
        return { contentType, data: toBase64(new Uint8Array(await blob.arrayBuffer())) };
      }
    }
    throw new Error("image too big");
  } finally {
    bitmap.close();
  }
}
