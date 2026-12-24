// The documentation of a project (#566): Markdown pages in `docs/` of its repository, with the
// README at its root as the first one, as GitHub shows them. They link to each other with
// relative links (`setup.md`), which the preview of the editor follows.

/** The folder that holds the pages. */
export const DOCS_FOLDER = "docs";

/** A page of the documentation: the README at the root, or a Markdown file under `docs/`. */
export const isDocPage = (path: string) =>
  /^readme\.md$/i.test(path) || (path.startsWith(`${DOCS_FOLDER}/`) && /\.md$/i.test(path));

/** The pages of a branch, the README first, then by path. */
export function docPagesOf(paths: readonly string[]) {
  return paths
    .filter(isDocPage)
    .toSorted((a, b) =>
      a.includes("/") === b.includes("/") ? a.localeCompare(b) : a.includes("/") ? 1 : -1,
    );
}

/**
 * The file of a new page, from its title: `Getting started` gives `docs/getting-started.md`.
 * Undefined for a title with no letter or digit to name it by.
 */
export function pagePathOf(title: string) {
  const slug = title
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
  return slug === "" ? undefined : `${DOCS_FOLDER}/${slug}.md`;
}

/** What a new page holds: its title, as its heading. */
export const pageTextOf = (title: string) => `# ${title.trim()}\n`;

/**
 * The files of a branch as its drafts leave them: those it has, those a draft adds, without those
 * a draft deletes.
 */
export function filesWithDrafts(
  paths: readonly string[],
  drafts: readonly { path: string; kind: "added" | "modified" | "deleted" }[] | undefined,
) {
  const files = new Set(paths);
  for (const draft of drafts ?? []) {
    if (draft.kind === "deleted") files.delete(draft.path);
    else files.add(draft.path);
  }
  return files;
}

/**
 * The file a link of a Markdown file names, from the folder of that file: `setup.md`,
 * `../guide/setup.md#install`, `/docs/setup.md` from the root of the repository. Undefined for a
 * link that is not to another Markdown file of the branch (a web address, an anchor of the page),
 * or that would go above the root.
 */
export function pageOf(from: string, href: string) {
  const match = /^([^:#?]+\.md)(?:#.*)?$/i.exec(href);
  if (!match) return undefined;
  const target = match[1]!;
  const parts = target.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}
