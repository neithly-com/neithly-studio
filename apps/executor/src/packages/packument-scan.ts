/**
 * Reads the document npm serves for a package (its "packument") as it arrives, keeping only what
 * the page of a package shows. The whole document is 11 to 69 MB for the largest packages (`next`,
 * `typescript`, `vite`, `prisma`), almost all of it the manifest of every version: parsed whole it
 * would cost several times its size in memory at each page opened. Here only the top-level fields
 * the page reads, the manifest of the one version asked for and the names of all the versions are
 * kept, whatever the size of the document.
 *
 * It follows JSON as far as it needs: strings and their escapes, nesting, and the key of each
 * value. The parts kept are parsed with `JSON.parse`, so a document that is not JSON ends in an
 * error there or gives nothing the caller can use.
 */

/** The top-level fields of a packument kept whole. */
const KEPT = new Set([
  "dist-tags",
  "time",
  "readme",
  "maintainers",
  "description",
  "license",
  "repository",
]);

export interface ScannedPackument {
  /** The top-level fields of the document that the page reads, found in it. */
  fields: Record<string, unknown>;
  /** The names of every version, in the order of the document. */
  versionNames: string[];
  /** The manifest of the version asked for, when the document has it. */
  version: unknown;
  /** The version the request resolved to (a tag read through `dist-tags`), if it did. */
  resolved: string | undefined;
}

type Slot = { field: string } | { version: true };

interface Capture {
  slot: Slot;
  parts: string[];
  /** Where the part of the value in the current chunk starts. */
  start: number;
  kind: "string" | "container" | "literal";
  /** The depth of the container that holds the value. */
  level: number;
  /** The characters held so far: past `MAX_VALUE_CHARS` they are dropped, and the value with them. */
  held: number;
  tooLarge: boolean;
}

/**
 * The most a kept value may hold. A readme is a few tens of KB, the dates of a package some hundreds
 * of KB; a value past this is left out (the page then lacks it) rather than held, since it is held
 * as text, then joined, then parsed.
 */
const MAX_VALUE_CHARS = 4 * 1024 * 1024;

const QUOTE = 34;
const BACKSLASH = 92;
const COMMA = 44;
const COLON = 58;
const OPEN_OBJECT = 123;
const CLOSE_OBJECT = 125;
const OPEN_ARRAY = 91;
const CLOSE_ARRAY = 93;

export class PackumentScanner {
  private readonly stack: ("o" | "a")[] = [];
  private inString = false;
  private escaped = false;
  /** The string being read is a key. */
  private isKey = false;
  /** The next string, in an object, is a key. */
  private expectKey = false;
  private keyChars: string[] = [];
  /** The top-level key whose value is being read. */
  private topKey: string | undefined;
  /** A kept value follows the colon that comes next. */
  private pending: Slot | undefined;
  /** The colon was read: the next character starts the value to keep. */
  private awaiting: Slot | undefined;
  private capture: Capture | undefined;
  private finished = false;
  private readonly fields: Record<string, unknown> = {};
  private readonly names: string[] = [];
  private version: unknown;
  private target: string | undefined;

  /** `wanted`: an exact version, or a tag that `dist-tags` (which npm puts first) resolves. */
  constructor(private readonly wanted: string) {
    if (/^\d/.test(wanted)) this.target = wanted;
  }

  push(text: string): void {
    if (this.finished) return;
    if (this.capture) this.capture.start = 0;
    for (let i = 0; i < text.length; i += 1) {
      const c = text.charCodeAt(i);
      if (this.inString) {
        if (this.escaped) {
          this.escaped = false;
          if (this.isKey) this.keyChars.push(text[i] ?? "");
        } else if (c === BACKSLASH) {
          this.escaped = true;
          if (this.isKey) this.keyChars.push("\\");
        } else if (c === QUOTE) {
          this.inString = false;
          if (this.isKey) this.keyEnded();
          else if (this.capture?.kind === "string") this.end(text, i + 1);
        } else if (this.isKey) {
          this.keyChars.push(text[i] ?? "");
        }
        continue;
      }
      if (c === 32 || c === 10 || c === 13 || c === 9) continue;
      if (this.awaiting) {
        this.capture = {
          slot: this.awaiting,
          parts: [],
          start: i,
          kind:
            c === QUOTE
              ? "string"
              : c === OPEN_OBJECT || c === OPEN_ARRAY
                ? "container"
                : "literal",
          level: this.stack.length,
          held: 0,
          tooLarge: false,
        };
        this.awaiting = undefined;
      }
      switch (c) {
        case QUOTE:
          this.inString = true;
          this.isKey = this.expectKey && this.stack[this.stack.length - 1] === "o";
          if (this.isKey) this.keyChars = [];
          break;
        case OPEN_OBJECT:
        case OPEN_ARRAY:
          this.stack.push(c === OPEN_OBJECT ? "o" : "a");
          this.expectKey = c === OPEN_OBJECT;
          break;
        case CLOSE_OBJECT:
        case CLOSE_ARRAY:
          // A number or a literal has no end of its own: the closer of its container ends it.
          if (this.capture?.kind === "literal") this.end(text, i);
          this.stack.pop();
          this.expectKey = false;
          if (this.capture?.kind === "container" && this.stack.length === this.capture.level) {
            this.end(text, i + 1);
          }
          if (this.stack.length === 0) {
            this.finished = true;
            return;
          }
          break;
        case COMMA:
          if (this.capture?.kind === "literal") this.end(text, i);
          this.expectKey = this.stack[this.stack.length - 1] === "o";
          break;
        case COLON:
          this.expectKey = false;
          this.awaiting = this.pending;
          this.pending = undefined;
          break;
        default:
          break;
      }
    }
    if (this.capture) this.hold(this.capture, text.slice(this.capture.start));
  }

  private hold(capture: Capture, part: string) {
    if (capture.tooLarge) return;
    capture.held += part.length;
    if (capture.held > MAX_VALUE_CHARS) {
      capture.tooLarge = true;
      capture.parts = [];
      return;
    }
    capture.parts.push(part);
  }

  private keyEnded() {
    let key = this.keyChars.join("");
    try {
      key = JSON.parse(`"${key}"`) as string;
    } catch {
      // Kept as written: it matches no key the page reads.
    }
    if (this.stack.length === 1) {
      this.topKey = key;
      if (KEPT.has(key)) this.pending = { field: key };
    } else if (this.stack.length === 2 && this.topKey === "versions") {
      this.names.push(key);
      if (key === this.target) this.pending = { version: true };
    }
  }

  private end(text: string, to: number) {
    const capture = this.capture;
    if (!capture) return;
    this.capture = undefined;
    this.hold(capture, text.slice(capture.start, to));
    if (capture.tooLarge) return;
    let value: unknown;
    try {
      value = JSON.parse(capture.parts.join(""));
    } catch {
      // Not JSON after all: the field is left out and the caller finds it missing.
      return;
    }
    if ("version" in capture.slot) {
      this.version = value;
      return;
    }
    this.fields[capture.slot.field] = value;
    if (capture.slot.field === "dist-tags" && this.target === undefined) {
      const tag = (value as Record<string, unknown> | null)?.[this.wanted];
      if (typeof tag === "string") this.target = tag;
    }
  }

  /** Whether the document was read to the end of its object, with no value left open. */
  get complete(): boolean {
    return this.finished && this.capture === undefined;
  }

  result(): ScannedPackument {
    return {
      fields: this.fields,
      versionNames: this.names,
      version: this.version,
      resolved: this.target,
    };
  }
}
