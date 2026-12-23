import type { LinkOptions } from "@tanstack/react-router";

import { blocksOf, type InternalLinks } from "#src/components/markdown";
import { i18n } from "#src/i18n/i18n";
import { SOURCE_LANGUAGE } from "#src/i18n/languages";

// The user guide inside the console (#567): the pages of `docs/user`, in English, and their
// translation in `docs/user/<language>`, read as they are written. The repository keeps one copy
// of the guide, which GitHub shows too; the console bundles it at build time.

const SOURCES = import.meta.glob<string>("../../../../../docs/user/**/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
});

// The versions of a workflow (ADR 0022) are a page of the guide too, written with the texts of
// the console: its title is one of them, and its sections start at `#`.
const VERSIONS = import.meta.glob<string>("../../locales/*/versions.md", {
  eager: true,
  query: "?raw",
  import: "default",
});

/** The groups of the contents, in the order they are read; each name is in shell.json. */
export const GUIDE_GROUPS = [
  { name: "start", pages: ["installation", "accounts", "updates", "first-project"] },
  {
    name: "build",
    pages: [
      "projects",
      "branches",
      "extensions",
      "editor",
      "visual-editor",
      "tables",
      "code-view",
      "commit",
      "workflows",
      "access",
    ],
  },
  { name: "run", pages: ["environments", "events-and-flow", "checks", "runs"] },
  {
    name: "more",
    pages: ["your-code", "code-reference", "ai-assistants", "personal-data", "versions"],
  },
] as const;

/** The pages of the guide, in the order of its contents; `README` is its first page. */
export const GUIDE_PAGES = GUIDE_GROUPS.flatMap((group) => [...group.pages]);

export type GuidePage = (typeof GUIDE_PAGES)[number] | "README";

export const isGuidePage = (page: string): page is GuidePage =>
  page === "README" || (GUIDE_PAGES as readonly string[]).includes(page);

function versionsSource(language: string) {
  const text = VERSIONS[`../../locales/${language}/versions.md`];
  if (text === undefined) return undefined;
  const title = i18n.getFixedT(language, "shell")("help.versions.title");
  return `# ${title}\n\n${text.replaceAll(/^(#+) /gm, "#$1 ")}`;
}

const sourceOf = (page: GuidePage, language: string) => {
  if (page === "versions") return versionsSource(language);
  return SOURCES[
    language === SOURCE_LANGUAGE
      ? `../../../../../docs/user/${page}.md`
      : `../../../../../docs/user/${language}/${page}.md`
  ];
};

/** Its title (its `#`), and the rest of its text, its sections starting at `##`. */
function split(source: string) {
  const [first, ...rest] = source.split("\n");
  return first?.startsWith("# ")
    ? { title: first.slice(2).trim(), body: rest.join("\n") }
    : { title: "", body: source };
}

/**
 * The anchor of a heading, as GitHub makes it: `Read a run` gives `read-a-run`, so that a link
 * of the guide works on GitHub and in the console alike.
 */
export const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replaceAll(/\s/g, "-");

const headingsOf = (body: string) =>
  blocksOf(body).flatMap((block) => (block.kind === "heading" ? [block.text] : []));

/** The group of a page, none for the first page. */
export const groupOf = (page: GuidePage) =>
  GUIDE_GROUPS.find((group) => (group.pages as readonly string[]).includes(page))?.name;

/** The pages before and after one, in the order of the contents. */
export function neighboursOf(page: GuidePage) {
  const order: GuidePage[] = ["README", ...GUIDE_PAGES];
  const at = order.indexOf(page);
  return { previous: order[at - 1], next: order[at + 1] };
}

/**
 * A page of the guide in a language, or in English when it has no translation. The anchors of its
 * sections are those of the English page, section for section, in every language: a help button
 * and a link of the guide name one section whatever the language shown (a test checks that each
 * translation has the same sections).
 */
export function guidePage(page: GuidePage, language: string) {
  const english = split(sourceOf(page, SOURCE_LANGUAGE) ?? "");
  const shown = split(sourceOf(page, language) ?? sourceOf(page, SOURCE_LANGUAGE) ?? "");
  return { ...shown, ids: headingsOf(english.body).map(anchorOf) };
}

/** The level of each heading of a page in a language, none when it has no translation. */
export function headingLevelsOf(page: GuidePage, language: string) {
  const source = sourceOf(page, language);
  return source === undefined
    ? undefined
    : blocksOf(source).flatMap((block) => (block.kind === "heading" ? [block.level] : []));
}

/** Every link of a page of the guide, in a language: what a test checks leads somewhere. */
export function linksOf(page: GuidePage, language: string) {
  // A link written as code (`[Install](setup.md)`) is an example, not a link.
  const text = (sourceOf(page, language) ?? "").replaceAll(/`[^`\n]*`/g, "");
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]!);
}

/** The anchors of the sections of a page: where a help button may lead. */
export const sectionsOf = (page: GuidePage) => guidePage(page, SOURCE_LANGUAGE).ids;

/** Where the guide opens, at a page and a section of it. */
export function guideLink(page: GuidePage = "README", section?: string): LinkOptions {
  return page === "README"
    ? { to: "/help", hash: section }
    : { to: "/help/$page", params: { page }, hash: section };
}

/** A link of the guide to one of its own pages (`runs.md#read-a-run`) stays in the console. */
export const guideLinks: InternalLinks = (href) => {
  const match = /^([\w-]+)\.md(?:#([\w-]+))?$/.exec(href);
  if (!match || !isGuidePage(match[1]!)) return undefined;
  return guideLink(match[1] as GuidePage, match[2]);
};
