import type { LanguageServerStatus } from "#src/lib/editor/language-server";

/**
 * The files whose drafts change what an install brings: a package added to a `package.json`, a
 * new workspace. Nothing installs a draft, only a commit does (the checks start with the install),
 * so until then the packages they name are not in the folder TypeScript reads (H1).
 */
const INSTALL_FILES = /(?:^|\/)(?:package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml)$/;

/**
 * TypeScript 2307 for a package: a bare name (`drizzle-orm`, `@repo/workflow`), which is what a
 * missing install looks like. A relative path (`./tables/x`) or a `#src/…` import is a file of the
 * project, no install brings it: a typo in one stays counted.
 */
export const isMissingModule = (message: string) => {
  const name = /^Cannot find module '([^']+)'/.exec(message)?.[1];
  return name !== undefined && !/^[./#]/.test(name);
};

/**
 * Whether an install is still due for what TypeScript reads: the server says its packages are not
 * installed (or being, or that the install failed), or a draft changes the packages of the branch.
 * Meanwhile « Cannot find module » says only that: it is no mistake of the code, and counting it
 * showed 90 to 209 errors on a project the checks pass (H1). Any other error stays counted, and
 * so does this one once nothing is due: a real unknown module is still shown.
 */
export function installDue(
  status: LanguageServerStatus,
  drafts: readonly { path: string; kind: string }[],
  /**
   * A job of the branch is installing it: the server running was started before, and keeps
   * answering « Cannot find module » for what the install brings until the page connects again.
   */
  installRunning = false,
) {
  return (
    installRunning ||
    status === "not-installed" ||
    status === "installing" ||
    status === "install-failed" ||
    drafts.some((draft) => draft.kind !== "deleted" && INSTALL_FILES.test(draft.path))
  );
}

/** What is counted of the errors of a file: all of them, or all but the unresolved modules. */
export function countable<T extends { message: string }>(errors: readonly T[], due: boolean): T[] {
  return due ? errors.filter((error) => !isMissingModule(error.message)) : [...errors];
}
