// Prints the records of docs/decisions: number, title and status, read from each record, so the
// directory is the only list and two pull requests adding records never edit the same line.
// Usage: pnpm decisions [text]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const directory = join(import.meta.dirname, "..", "docs", "decisions");

export interface Decision {
  file: string;
  number: string;
  title: string;
  status: string;
}

/** The status is written as "Status: …" on its own line or after "Date: …." on the same one. */
export function readDecision(file: string, text: string): Decision {
  const heading = /^# (\d{4})[.\s—-]+(.+)$/m.exec(text);
  const status = /Status: ([^\n]*)/.exec(text);
  return {
    file,
    number: heading?.[1] ?? file.slice(0, 4),
    title: heading?.[2]?.trim() ?? file,
    status: status?.[1]?.trim() ?? "",
  };
}

export function readDecisions(): Decision[] {
  return readdirSync(directory)
    .filter((file) => /^\d{4}-.+\.md$/.test(file))
    .sort()
    .map((file) => readDecision(file, readFileSync(join(directory, file), "utf8")));
}

if (process.argv[1] === import.meta.filename) {
  const filter = process.argv.slice(2).join(" ").toLowerCase();
  for (const decision of readDecisions()) {
    const line = `${decision.number}  ${decision.title}${decision.status ? `  [${decision.status}]` : ""}`;
    if (line.toLowerCase().includes(filter)) console.log(line);
  }
}
