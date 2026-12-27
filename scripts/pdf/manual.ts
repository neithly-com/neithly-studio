/**
 * What the PDF build checks and reads in a manual, apart from the browser so that it is tested alone.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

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
  const manifest = JSON.parse(readFileSync(join(folder, "manual.json"), "utf8")) as Manifest;
  const errors: string[] = [];
  const listed = new Set(manifest.chapters);
  for (const file of readdirSync(folder)) {
    if (file.endsWith(".md") && !listed.has(file)) {
      errors.push(`${file} is in the folder but not in manual.json`);
    }
  }
  const chapters: Chapter[] = [];
  for (const file of manifest.chapters) {
    const match = NUMBERED.exec(file);
    if (!match) {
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
    chapters.push({ file, id: `ch-${match[1]}`, number: match[1]!, title, markdown });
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
  return path.startsWith(root + "/") && existsSync(path) ? path : undefined;
}
