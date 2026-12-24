/** `bytes` in base64. In slices: String.fromCharCode(...bytes) overflows the stack on a large file. */
export function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}
