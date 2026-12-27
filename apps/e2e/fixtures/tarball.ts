import { gzipSync } from "node:zlib";

/** One file of an archive: its path in it, and what it holds. */
export interface TarEntry {
  path: string;
  content: string;
}

/** The 512 bytes that open an entry of a tar archive, for a plain file of `size` bytes. */
function header(path: string, size: number) {
  const block = Buffer.alloc(512);
  block.write(path, 0);
  block.write("0000644\0", 100);
  block.write("0000000\0", 108);
  block.write("0000000\0", 116);
  block.write(`${size.toString(8).padStart(11, "0")}\0`, 124);
  block.write("00000000000\0", 136);
  // The checksum is that of the header with spaces in its own place.
  block.write("        ", 148);
  block.write("0", 156);
  block.write("ustar\u000000", 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return block;
}

/** A `.tar.gz` of plain files, as the registry and GitHub serve them: only what the tools read. */
export function tarball(entries: readonly TarEntry[]) {
  const blocks = entries.flatMap(({ path, content }) => {
    const bytes = Buffer.from(content);
    return [header(path, bytes.length), bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512)];
  });
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
