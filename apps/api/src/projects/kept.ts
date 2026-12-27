/** What a value may weigh to be kept: past it, one file would push out all the others. */
const SHARE = 1 / 100;

/**
 * Answers that never change for their key, kept in memory up to `room` characters: the ones asked
 * longest ago leave first. For what is asked again and again within minutes, as the preview of an
 * extension asks for the same hundred files at each choice.
 */
export class Kept<Value> {
  private readonly entries = new Map<string, { value: Value; size: number }>();
  private size = 0;

  constructor(private readonly room = 8_000_000) {}

  /** Wrapped, since a value may be `undefined`: a file known to be absent. */
  get(key: string): { value: Value } | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    // Asked again: the last to leave.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  /** Keeps `value`, whose text has `length` characters. */
  keep(key: string, value: Value, length: number) {
    const size = key.length + length;
    if (size > this.room * SHARE) return;
    this.size += size - (this.entries.get(key)?.size ?? 0);
    this.entries.delete(key);
    this.entries.set(key, { value, size });
    for (const [oldest, entry] of this.entries) {
      if (this.size <= this.room) break;
      this.entries.delete(oldest);
      this.size -= entry.size;
    }
  }
}
