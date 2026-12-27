import { randomBytes } from "node:crypto";

type Kept<Value> = { value: Value; until: number };

/**
 * Values handed out under a random name and read back once, within some minutes. In memory, not in
 * the database: it is the tool's own API alone, one process (ADR 0021), and a restart only makes
 * the person start again.
 *
 * It holds `most` values at most: past that, the oldest makes room, whose person starts again.
 */
export class OnceStore<Value> {
  // In the order of their end too: each value is kept as long as the others.
  private readonly kept = new Map<string, Kept<Value>>();

  constructor(
    private readonly minutes: number,
    private readonly most = 10_000,
  ) {}

  /** Keep `value` and name it. */
  put(value: Value) {
    const now = Date.now();
    // From the oldest, up to the first that still serves: the others end after it.
    for (const [name, one] of this.kept) {
      if (one.until > now && this.kept.size < this.most) break;
      this.kept.delete(name);
    }
    const name = randomBytes(24).toString("base64url");
    this.kept.set(name, { value, until: now + this.minutes * 60_000 });
    return name;
  }

  /** The value of `name`, if it is there and not ended; it is gone. */
  take(name: string) {
    const one = this.kept.get(name);
    this.kept.delete(name);
    return one && one.until > Date.now() ? one.value : undefined;
  }
}
