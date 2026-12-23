import type { LinkOptions } from "@tanstack/react-router";

import { GUIDE_PAGES, isGuidePage, type GuidePage } from "#src/components/guide/guide-pages";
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

function versionsSource(language: string) {
  const text = VERSIONS[`../../locales/${language}/versions.md`];
  if (text === undefined) return undefined;
  const title = i18n.getFixedT(language, "shell")("help.versions.title");
  return `# ${title}\n\n${text.replaceAll(/^(#+) /gm, "#$1 ")}`;
}

const IMAGES = import.meta.glob<string>("../../../../../docs/user/images/**/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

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

/** The address of an image a page shows, its path read from the file of the page. */
export function imageOf(page: GuidePage, language: string, src: string) {
  const translated = language !== SOURCE_LANGUAGE && sourceOf(page, language) !== undefined;
  const file = translated ? `${language}/${page}` : page;
  const path = new URL(src, `https://guide/${file}`).pathname.slice(1);
  return IMAGES[`../../../../../docs/user/${path}`];
}

/** The level of each heading of a page in a language, none when it has no translation. */
export function headingLevelsOf(page: GuidePage, language: string) {
  const source = sourceOf(page, language);
  return source === undefined
    ? undefined
    : blocksOf(source).flatMap((block) => (block.kind === "heading" ? [block.level] : []));
}

/** The path of each image a page shows in a language, as written. */
export function imagesOf(page: GuidePage, language: string) {
  return blocksOf(sourceOf(page, language) ?? "").flatMap((block) =>
    block.kind === "image" ? [block.src] : [],
  );
}

/** Every link of a page of the guide, in a language: what a test checks leads somewhere. */
export function linksOf(page: GuidePage, language: string) {
  // A link written as code (`[Install](setup.md)`) is an example, not a link.
  const text = (sourceOf(page, language) ?? "").replaceAll(/`[^`\n]*`/g, "");
  return [...text.matchAll(/(?<!!\[[^\]]*)\]\(([^)\s]+)\)/g)].map((match) => match[1]!);
}

/** The anchors of the sections of a page: where a help button may lead. */
export const sectionsOf = (page: GuidePage) => guidePage(page, SOURCE_LANGUAGE).ids;

/** Where the guide opens, at a page and a section of it. */
export function guideLink(page: GuidePage = "README", section?: string): LinkOptions {
  if (page === "README") return { to: "/help", hash: section };
  const [folder, name] = page.split("/");
  if (name === undefined) return { to: "/help/$page", params: { page }, hash: section };
  return folder === "guides"
    ? { to: "/help/guides/$page", params: { page: name }, hash: section }
    : { to: "/help/reference/$page", params: { page: name }, hash: section };
}

/**
 * The anchor an English section has in a language: sections match one for one (a test checks it),
 * so a French page can link `updates.md#sauvegarder`, which GitHub resolves, while the console
 * keeps the English anchors it scrolls by.
 */
export const anchorsOf = (page: GuidePage, language: string) =>
  headingsOf(split(sourceOf(page, language) ?? "").body).map(anchorOf);

function englishAnchor(page: GuidePage, language: string, section: string) {
  const own = anchorsOf(page, language);
  const at = own.indexOf(section);
  return at === -1 ? section : (sectionsOf(page)[at] ?? section);
}

/**
 * A link of a page of the guide to another (`runs.md#read-a-run`, `../reference/files.md` from a
 * guide) stays in the console.
 */
export const guideLinksFrom =
  (from: GuidePage, language: string = SOURCE_LANGUAGE): InternalLinks =>
  (href) => {
    const match = /^((?:[\w.-]+\/)*[\w-]+)\.md(?:#([^\s#]+))?$/u.exec(href);
    if (!match) return undefined;
    // Read as a path from the folder of the page, `docs/user` being the root.
    const page = new URL(match[1]!, `https://guide/${from}`).pathname.slice(1);
    if (!isGuidePage(page)) return undefined;
    const section = match[2];
    return guideLink(
      page,
      section === undefined || language === SOURCE_LANGUAGE
        ? section
        : englishAnchor(page, language, section),
    );
  };
