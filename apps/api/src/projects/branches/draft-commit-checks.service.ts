import { isDeepStrictEqual } from "node:util";

import { Inject, Injectable } from "@nestjs/common";
import { type Db, draftsTable } from "@repo/db";
import { SDK_FOLDER } from "@repo/extensions/apply";
import { LOCK_FILE, readLock } from "@repo/extensions/lock";
import { answerFile } from "@repo/extensions/services";
import { findSecrets } from "@repo/schemas";
import { scriptRuleRefusal } from "@repo/schemas/builds";
import { and, eq, sql } from "drizzle-orm";

import { DB } from "#src/database";
import {
  LOCKFILE,
  PACKAGE_FILE,
  packageDraftsOf,
  textOnBranch,
} from "#src/projects/branches/package-drafts";
import { type KeyUse, KeyWarnings } from "#src/projects/confirmations/key-warnings.service";
import { ExecutorClient, ExecutorError, isMissing } from "#src/projects/repository/executor-client";
import { isIgnored } from "#src/projects/repository/ignored-paths";
import { refuse } from "#src/refusals";

/** The list of the extensions an app runs, which the tool writes. */
const APP_EXTENSIONS = /^apps\/[^/]+\/src\/extensions\.ts$/;

/** Who commits: what the commit may hold, and which warnings it may go past, depend on it. */
export interface Committer {
  /** An admin may allow an install script; whoever else commits may not (ADR 0089). */
  admin: boolean;
  /** With an API key: a script or an assistant, which goes past no warning alone (ADR 0111). */
  key: KeyUse | undefined;
}

/**
 * What a commit of drafts checks before it writes (ADR 0089, #1711): that the files are not left
 * out by the `.gitignore`, that no install script is allowed but by an admin, and that a package or
 * an extension change is committed whole. Cut from `DraftsService`, which calls it from `commit`.
 */
@Injectable()
export class DraftCommitChecks {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(KeyWarnings) readonly keyWarnings: KeyWarnings,
  ) {}

  /**
   * The warnings of a commit: a draft that looks like it holds a secret, which a person goes past
   * with `acceptSecrets`. An API key goes past none, and the checks of its drafts must have passed.
   */
  async refuseWarnings(
    projectId: string,
    {
      branch,
      message,
      acceptSecrets,
    }: { branch: string; message: string; acceptSecrets?: boolean | undefined },
    rows: readonly { path: string; content: string | null; encoding: string; updatedAt: Date }[],
    { commit, by }: { commit: string; by: Committer },
  ) {
    const found = findSecrets(
      rows.flatMap((row) =>
        row.encoding === "utf-8" && row.content !== null
          ? [{ path: row.path, text: row.content }]
          : [],
      ),
    );
    if (by.key) {
      const paths = rows.map((row) => row.path).toSorted();
      this.keyWarnings.hold(
        {
          action: { kind: "commit", branch, parent: commit, message, paths },
          drafts: this.keyWarnings.draftsOf(rows),
          warnings: [
            ...(found.length > 0 ? [{ kind: "secrets" as const, findings: found }] : []),
            ...(await this.keyWarnings.ofDrafts(projectId, branch, { commit, rows }, by.key)),
          ],
        },
        by.key,
      );
    } else if (found.length > 0 && acceptSecrets !== true) {
      throw new ExecutorError(
        409,
        "secrets_found",
        `May hold a secret, which a commit keeps in the history for good: ${found.map((finding) => `${finding.path} line ${finding.line} (${finding.kind})`).join(", ")}. Untick or discard the file and use a variable of the environment; to commit anyway, send acceptSecrets`,
        undefined,
        undefined,
        found,
      );
    }
  }

  /**
   * A package change is committed whole (ADR 0089): when the branch holds a draft of the lockfile,
   * the commit takes every draft of the manifests, of the workspace file and of that lockfile, and
   * the lockfile must be the one the manifests ask, or the branch would refuse every install.
   * True when it did the check, so that the tool does not write the lockfile again after it.
   */
  async checkPackageCommit(projectId: string, branch: string, paths: readonly string[]) {
    if (!paths.some((path) => PACKAGE_FILE.test(path))) return false;
    const held = await packageDraftsOf(this.db, projectId, branch);
    if (!held.some((draft) => draft.path === LOCKFILE)) return false;
    const apart = held.filter((draft) => !paths.includes(draft.path));
    if (apart.length > 0) {
      throw new ExecutorError(
        400,
        "invalid",
        `A package change is committed whole: also take ${apart.map((draft) => draft.path).join(", ")}`,
      );
    }
    const checked = await this.executor.verifyPackages(
      projectId,
      branch,
      held.map(({ path, content }) => ({ path, content })),
    );
    if (!checked.consistent) {
      throw new ExecutorError(
        400,
        "invalid",
        "The lockfile does not hold what the manifests ask: change the package again, or give up its drafts",
      );
    }
    return true;
  }

  /**
   * A change of an extension is committed whole (#1711): a new version, what the project sets on its
   * routes, its settings, its base address, the services it may use and who answers them. The lock
   * file, the list of the extensions of an app, the files of the extension and the runtime that
   * reads them say one thing. Its `data/` folder is the person's, committed when they like.
   */
  async checkExtensionCommit(projectId: string, branch: string, paths: readonly string[]) {
    if (!paths.some((path) => path === LOCK_FILE || APP_EXTENSIONS.test(path))) return;
    const held = await this.db
      .select({
        path: draftsTable.path,
        // The text of the lock file alone: the others may be large, and only their path is read.
        lock: sql<
          string | null
        >`case when ${draftsTable.path} = ${LOCK_FILE} then ${draftsTable.content} end`,
      })
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
    const next = held.find((draft) => draft.path === LOCK_FILE);
    if (next === undefined) return;
    const head = await textOnBranch(this.executor, projectId, branch, LOCK_FILE);
    let before, after;
    try {
      before = readLock(head);
      after = readLock(next.lock ?? undefined);
    } catch {
      // A lock file the tool cannot read says nothing of what goes with it.
      return;
    }
    const all = Object.keys({ ...before.extensions, ...after.extensions });
    const entriesOf = (slug: string) => [before.extensions[slug], after.extensions[slug]];
    const services = Object.keys({ ...before.services, ...after.services }).filter(
      (service) => before.services?.[service] !== after.services?.[service],
    );
    const changed = all.filter((slug) => {
      const [was, is] = entriesOf(slug);
      return !isDeepStrictEqual(was, is);
    });
    if (changed.length === 0 && services.length === 0) return;
    // Who answers a service is written in every application that runs an extension.
    const written = services.length > 0 ? all : changed;
    const apps = new Set(
      written.flatMap((slug) => entriesOf(slug).flatMap((it) => it?.apps ?? [])),
    );
    const prefixes = [
      ...changed.flatMap((slug) => [`packages/${slug}/`, `packages/db/src/kept/${slug}/`]),
      // The runtime the extensions run on is written with them.
      `${SDK_FOLDER}/`,
    ];
    const shared = new Set([
      LOCK_FILE,
      "pnpm-workspace.yaml",
      "pnpm-lock.yaml",
      "packages/db/package.json",
      "packages/db/src/extensions.ts",
      "packages/db/src/schema.ts",
      // Where the code of the project answers one, which the list imports.
      ...[...apps].flatMap((app) => services.map((service) => answerFile(app, service))),
      ...[...apps].flatMap((app) =>
        [
          "package.json",
          ".env.example",
          "src/app.module.ts",
          "src/database.ts",
          "src/extensions.ts",
        ].map((file) => `apps/${app}/${file}`),
      ),
    ]);
    const apart = held.filter(
      ({ path }) =>
        !paths.includes(path) &&
        (shared.has(path) ||
          (prefixes.some((prefix) => path.startsWith(prefix)) &&
            !changed.some((slug) => path.startsWith(`packages/${slug}/data/`)))),
    );
    if (apart.length > 0) {
      throw new ExecutorError(
        400,
        "invalid",
        `An extension change is committed whole: also take ${apart
          .map((draft) => draft.path)
          .toSorted()
          .join(", ")}`,
      );
    }
  }

  /**
   * Only an admin allows the install script of a package (ADR 0089): the screen of the packages says
   * so, and a commit of `pnpm-workspace.yaml` that allows one it did not must say the same, or the
   * rule would hold only for the screen.
   */
  async refuseScriptAllowance(
    projectId: string,
    branch: string,
    rows: readonly { path: string; content: string | null; encoding: string }[],
    admin: boolean,
  ) {
    const row = rows.find((one) => one.path === "pnpm-workspace.yaml");
    if (admin || row === undefined || row.content === null || row.encoding !== "utf-8") return;
    const reason = scriptRuleRefusal(
      await textOnBranch(this.executor, projectId, branch, "pnpm-workspace.yaml"),
      row.content,
    );
    if (reason !== undefined) {
      throw refuse.forbidden(
        "admin_only",
        `Only an admin allows the install script of a package, and pnpm-workspace.yaml cannot be checked otherwise (${reason}): change it back, or ask an admin`,
      );
    }
  }

  /**
   * Refuses a commit of a file the `.gitignore` of the project leaves out and the branch does not
   * track yet: the draft writes it whatever git would say, and `.env` went in this way. A file
   * already tracked is committed, as git itself does. The draft of `.gitignore` counts, as the
   * next commit would hold it. Only the root `.gitignore` is read: a nested one is not (a known
   * limit, left to the next time a project needs it).
   */
  async refuseIgnored(
    projectId: string,
    branch: string,
    rows: { path: string }[],
    tracked: ReadonlyMap<string, string | null>,
  ) {
    const [draft] = await this.db
      .select({ content: draftsTable.content })
      .from(draftsTable)
      .where(
        and(
          eq(draftsTable.projectId, projectId),
          eq(draftsTable.branch, branch),
          eq(draftsTable.path, ".gitignore"),
        ),
      );
    let text: string | null | undefined = draft?.content;
    if (text === undefined) {
      try {
        text = (await this.executor.file(projectId, branch, ".gitignore")).content;
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    const patterns = (text ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#"));
    const left = rows.filter(
      (row) => (tracked.get(row.path) ?? null) === null && isIgnored(row.path, patterns),
    );
    if (left.length > 0) {
      throw new ExecutorError(
        409,
        "draft_ignored",
        `${left.map((row) => row.path).join(", ")} ${left.length === 1 ? "is" : "are"} left out by the .gitignore of the project, so ${left.length === 1 ? "it is" : "they are"} not committed. Discard the draft${left.length === 1 ? "" : "s"}, or remove the line of the .gitignore that takes ${left.length === 1 ? "it" : "them"} if it should be in the repository.`,
        left.map((row) => row.path),
      );
    }
  }
}
