import { guidePage } from "#src/components/guide/guide";
import { GUIDE_PAGES, type GuidePage } from "#src/components/guide/guide-pages";
import { blocksOf } from "#src/components/markdown";

// The search of the guide (R13): read in the browser, over the pages it bundles, section by
// section, so that a result leads to the place that says what was typed.

export interface Section {
  page: GuidePage;
  /** The anchor of the section, none for what comes before the first one. */
  anchor?: string | undefined;
  pageTitle: string;
  /** The heading of the section, the title of the page before the first one. */
  title: string;
  text: string;
}

/** A line of the guide as it reads: a link as its words, no mark of code, bold or italic. */
export const plain = (line: string) =>
  line
    .replaceAll(/\[([^[\]]+)\]\([^)\s]+\)/g, "$1")
    .replaceAll(/\*\*|`|(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, "");

/**
 * Without case nor accents, so that « evenement » finds « Événement ». Each letter keeps its
 * place, which is where the words found are marked.
 */
export const fold = (text: string) => text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

function sectionsOfPage(page: GuidePage, language: string): Section[] {
  const { title, body, ids } = guidePage(page, language);
  const sections: Section[] = [{ page, pageTitle: title, title, text: "" }];
  let heading = 0;
  for (const block of blocksOf(body)) {
    if (block.kind === "heading") {
      const anchor = ids[heading++];
      sections.push({ page, anchor, pageTitle: title, title: plain(block.text), text: "" });
      continue;
    }
    const lines =
      block.kind === "list"
        ? block.items
        : block.kind === "table"
          ? [block.head, ...block.rows].map((row) => row.join(" · "))
          : [block.kind === "image" ? block.alt : block.text];
    const section = sections.at(-1)!;
    section.text += `${section.text ? " " : ""}${lines.map(plain).join(" ")}`;
  }
  return sections;
}

const index = new Map<string, Section[]>();

function indexOf(language: string) {
  let sections = index.get(language);
  if (!sections) {
    const pages: GuidePage[] = ["README", ...GUIDE_PAGES];
    sections = pages.flatMap((page) => sectionsOfPage(page, language));
    index.set(language, sections);
  }
  return sections;
}

/** The most results listed: the rest is found by typing more. */
const SHOWN = 30;

/**
 * The sections that hold every word typed, those whose heading does first, then those of a page
 * whose title does.
 */
function matches(query: string, language: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const has = (text: string) => {
    const folded = fold(text);
    return words.every((word) => folded.includes(word));
  };
  const rank = (section: Section) => (has(section.title) ? 0 : has(section.pageTitle) ? 1 : 2);
  return indexOf(language)
    .filter((section) => has(`${section.pageTitle} ${section.title} ${section.text}`))
    .toSorted((a, b) => rank(a) - rank(b));
}

export const searchGuide = (query: string, language: string) =>
  matches(query, language).slice(0, SHOWN);

/**
 * The results page by page, a page where its best section is, with how many sections and pages
 * hold the words, those not listed included.
 */
export function searchByPage(query: string, language: string) {
  const found = matches(query, language);
  const groups = new Map<GuidePage, Section[]>();
  for (const section of found.slice(0, SHOWN)) {
    const sections = groups.get(section.page);
    if (sections) sections.push(section);
    else groups.set(section.page, [section]);
  }
  return {
    total: found.length,
    pages: new Set(found.map((section) => section.page)).size,
    groups: [...groups].map(([page, items]) => ({ page, title: items[0]!.pageTitle, items })),
  };
}

/** The part of a text around the first word found in it. */
export function snippetOf(text: string, query: string) {
  const folded = fold(text);
  const found = fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => folded.indexOf(word))
    .filter((at) => at >= 0);
  const at = found.length > 0 ? Math.min(...found) : 0;
  const start = at > 40 ? text.lastIndexOf(" ", at - 30) + 1 : 0;
  // About two lines of the dialog.
  const end = start + 170;
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

/** A text cut where the words typed are in it: every other part, from the second, is one. */
export function marked(text: string, query: string) {
  const folded = fold(text);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  let last = 0;
  for (let at = 0; at < folded.length; at++) {
    const word = words.find((candidate) => folded.startsWith(candidate, at));
    if (!word) continue;
    parts.push(text.slice(last, at), text.slice(at, at + word.length));
    last = at + word.length;
    at = last - 1;
  }
  parts.push(text.slice(last));
  return parts;
}
