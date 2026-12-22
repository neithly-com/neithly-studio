import { PROJECT_IMAGE_MAX_BYTES, PROJECT_IMAGE_TYPES, type ProjectImageKind } from "@repo/schemas";

/** Where the bytes of an image of a project are read; its version in the address renews the cache. */
export function projectImageUrl(
  project: { id: string; bannerImageAt?: string | null; iconImageAt?: string | null },
  kind: ProjectImageKind,
) {
  const at = kind === "banner" ? project.bannerImageAt : project.iconImageAt;
  return at ? `/projects/${project.id}/images/${kind}?v=${encodeURIComponent(at)}` : undefined;
}

/** Why a file is not taken, before it is sent: the same limits as the server's. */
export type ImageRefusal = "type" | "size";

/** The file as the API takes it, or why it does not. The server checks the bytes again. */
export async function readImageFile(file: File, kind: ProjectImageKind) {
  const contentType = PROJECT_IMAGE_TYPES.find((type) => type === file.type);
  if (contentType === undefined) {
    return { refused: "type" as const };
  }
  if (file.size > PROJECT_IMAGE_MAX_BYTES[kind]) {
    return { refused: "size" as const };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // In slices: String.fromCharCode(...bytes) overflows the stack on a large file.
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return { image: { contentType, data: btoa(binary) } };
}
