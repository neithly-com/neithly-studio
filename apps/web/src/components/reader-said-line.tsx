import { readerSaid } from "#src/lib/reader-said";

/** What the reader said of a failed call, under the problem that names it; nothing when that says it all. */
export function ReaderSaidLine({ message }: { message: string }) {
  const said = readerSaid(message);
  return said === undefined ? null : <span className="block text-xs wrap-anywhere">{said}</span>;
}
