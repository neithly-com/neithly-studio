// The names of the pages of the guide, apart from their texts (`guide.ts`): the route checks the
// page asked for before it loads them.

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
