/**
 * What the PDF build checks and reads in a manual, apart from the browser so that it is tested alone.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

export type Manifest = {
  title: string;
  subtitle: string;
  footer: string;
  contentsTitle: string;
  contentsLead: string;
  output: string;
  chapters: string[];
};

export type Chapter = { file: string; id: string; number: string; title: string; markdown: string };

const TEXT_KEYS = [
  "title",
  "subtitle",
  "footer",
  "contentsTitle",
  "contentsLead",
  "output",
] as const;

/** Reads `manual.json` without trusting it: a missing field is a message, not a crash later. */
function parseManifest(raw: unknown): { manifest?: Manifest; problem?: string } {
  if (typeof raw !== "object" || raw === null) return { problem: "manual.json is not an object" };
  const text = (key: string): string | undefined => {
    const value: unknown = Reflect.get(raw, key);
    return typeof value === "string" ? value : undefined;
  };
  const chapters: unknown = Reflect.get(raw, "chapters");
  const list = Array.isArray(chapters) ? chapters.filter((c) => typeof c === "string") : [];
  const [title, subtitle, footer, contentsTitle, contentsLead, output] = TEXT_KEYS.map(text);
  if (
    title === undefined ||
    subtitle === undefined ||
    footer === undefined ||
    contentsTitle === undefined ||
    contentsLead === undefined ||
    output === undefined ||
    !Array.isArray(chapters) ||
    list.length !== chapters.length
  ) {
    return { problem: `manual.json needs ${TEXT_KEYS.join(", ")} (texts) and chapters (a list)` };
  }
  return {
    manifest: { title, subtitle, footer, contentsTitle, contentsLead, output, chapters: list },
  };
}

/** `12-the-name.md` has the number 12: it names the chapter in the contents and its anchor. */
const NUMBERED = /^(\d{2})-[a-z0-9-]+\.md$/;

/**
 * Reads the chapters a manifest lists. A page of the folder that the list leaves out is an error, as
 * a listed page that is missing or has no title: a manual never ships without a page by accident.
 */
export function readManual(folder: string): {
  manifest: Manifest;
  chapters: Chapter[];
  errors: string[];
} {
  const parsed = parseManifest(JSON.parse(readFileSync(join(folder, "manual.json"), "utf8")));
  const errors: string[] = parsed.problem ? [parsed.problem] : [];
  const manifest: Manifest = parsed.manifest ?? {
    title: "",
    subtitle: "",
    footer: "",
    contentsTitle: "",
    contentsLead: "",
    output: "",
    chapters: [],
  };
  const listed = new Set(manifest.chapters);
  for (const file of readdirSync(folder)) {
    if (file.endsWith(".md") && !listed.has(file)) {
      errors.push(`${file} is in the folder but not in manual.json`);
    }
  }
  const chapters: Chapter[] = [];
  for (const file of manifest.chapters) {
    const number = NUMBERED.exec(file)?.[1];
    if (!number) {
      errors.push(`${file}: a chapter is named NN-name.md`);
      continue;
    }
    const path = join(folder, file);
    if (!existsSync(path)) {
      errors.push(`${file} is in manual.json but does not exist`);
      continue;
    }
    const markdown = readFileSync(path, "utf8");
    const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim();
    if (!title) {
      errors.push(`${file}: no "# Title" line`);
      continue;
    }
    chapters.push({ file, id: `ch-${number}`, number, title, markdown });
  }
  return { manifest, chapters, errors };
}

/**
 * Where a link of a page goes in the manual: a link to another chapter becomes an anchor, a link to
 * the web stays, and anything else (a file nobody can open in a PDF) is an error.
 */
export function resolveLink(
  href: string,
  chapters: readonly Pick<Chapter, "file" | "id">[],
): { href: string } | { error: string } {
  if (href.startsWith("#")) {
    return { href };
  }
  if (/^https?:\/\//.test(href) || href.startsWith("mailto:")) {
    return { href };
  }
  const [file, anchor] = href.split("#");
  const chapter = chapters.find((one) => one.file === file);
  if (!chapter) {
    return { error: `link to ${href}: not a chapter of the manual, nor an address of the web` };
  }
  return { href: anchor ? `#${chapter.id}-${anchor}` : `#${chapter.id}` };
}

/** The pages of a PDF, counted in the file itself: every page object of Chromium's output is plain. */
export function countPages(pdf: Buffer): number {
  return pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0;
}

/**
 * The path of a figure or an image a chapter shows, checked to stay in `docs/` (the folder holds the
 * figures; the screenshots of the user guide are reused from `docs/user/images`).
 */
export function assetPath(folder: string, src: string): string | undefined {
  const path = resolve(folder, src);
  const root = resolve(folder, "../..");
  const inside = relative(root, path);
  const stays = inside !== "" && !inside.startsWith("..") && !isAbsolute(inside);
  return stays && existsSync(path) ? path : undefined;
}
