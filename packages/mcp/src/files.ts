import { hiddenEffects, readFile } from "@repo/element-index";

import { ApiError, type Api } from "#src/api";

export const repository = (project: string) => `/projects/${project}/repository`;

export interface DraftRead {
  content: string | null;
  encoding: string;
  updatedAt: string;
}
export interface FileRead {
  content: string | null;
  encoding: string;
  commit: string;
  sha: string;
}

/** The answer of a route that says "not there" as 404: undefined, any other refusal is thrown. */
export async function orMissing<T>(call: Promise<unknown>) {
  try {
    return (await call) as T;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

/** The problems the editor would show for a file, in a sentence each. */
export function problemsOf(filePath: string, content: string) {
  if (!filePath.endsWith(".ts")) return [];
  return readFile(filePath, content).problems.map((problem) => ({
    severity: problem.severity,
    code: problem.code,
    message: problem.message,
    ...(problem.at ? { at: problem.at } : {}),
  }));
}

/** A file as the editor shows it: its draft, else the file of the branch; undefined when neither. */
export interface Shown {
  text: string;
  base: string;
  baseSha: string | null;
  /** The `updatedAt` of the draft it was read from: a save over it is refused if it moved since. */
  previous: string | null;
}

export async function readShown(api: Api, project: string, branch: string, path: string) {
  const draft = await orMissing<DraftRead & { base: string; baseSha: string | null }>(
    api.get(`${repository(project)}/drafts/file`, { branch, path }),
  );
  if (draft) {
    // A draft that deletes the file: it is not there.
    if (draft.content === null) return undefined;
    return {
      text: draft.content,
      base: draft.base,
      baseSha: draft.baseSha,
      previous: draft.updatedAt,
    } satisfies Shown;
  }
  const file = await orMissing<FileRead>(api.get(`${repository(project)}/file`, { branch, path }));
  if (!file || file.encoding !== "utf-8" || file.content === null) return undefined;
  return {
    text: file.content,
    base: file.commit,
    baseSha: file.sha,
    previous: null,
  } satisfies Shown;
}

/** The commit a branch is at. */
export async function headOf(api: Api, project: string, branch: string) {
  const repo = (await api.get(repository(project))) as {
    workspace: { branches: { name: string; head: string }[] } | null;
  };
  const head = repo.workspace?.branches.find((item) => item.name === branch)?.head;
  if (!head)
    throw new ApiError(`The branch ${branch} does not exist: create it with create_branch`);
  return head;
}

/** TypeScript as the project formats it; the formatter's own refusal for code it cannot parse. */
export async function formatted(
  api: Api,
  project: string,
  branch: string,
  path: string,
  content: string,
) {
  if (!path.endsWith(".ts")) return content;
  const answer = (await api.send("POST", `${repository(project)}/format`, {
    branch,
    path,
    content,
  })) as {
    content: string;
  };
  return answer.content;
}

/**
 * The calls of a workflow to a helper that reads the clock or draws a random value, its imported
 * files read: the checks of one file cannot see them.
 */
export async function hiddenEffectsOf(
  api: Api,
  project: string,
  branch: string,
  path: string,
  content: string,
) {
  const source = /^apps\/[^/]+\/src\//.exec(path)?.[0];
  if (!source || !path.endsWith(".workflow.ts")) return [];
  const imported = new Map<string, string>();
  await Promise.all(
    Object.values(readFile(path, content).imports)
      .filter((from) => from.startsWith("#src/"))
      .map(async (from) => {
        const shown = await readShown(api, project, branch, `${source}${from.slice(5)}.ts`);
        if (shown) imported.set(from, shown.text);
      }),
  );
  return hiddenEffects({ path, text: content }, imported).map(
    ({ severity, code, message, at }) => ({
      severity,
      code,
      message,
      ...(at ? { at } : {}),
    }),
  );
}

/** How long a call that checks may take: under the 60 s a client gives it. */
export const CHECK_WAIT_MS = 45_000;
/** The wait of a commit or a merge for its checks: less than a call that only checks. */
const GATE_WAIT_MS = 40_000;

interface Job {
  id: string;
  status: string;
  steps: { name: string; status: string; output?: string }[];
}

/**
 * Runs the checks of a branch with its drafts (types, lint, tests) and waits for them: what they
 * say, or the job to follow when they take longer.
 */
export async function checkDrafts(
  api: Api,
  project: string,
  branch: string,
  { deadline = Date.now() + CHECK_WAIT_MS, pauseMs = 3000, drafts = true } = {},
) {
  let job = (await api.send("POST", `${repository(project)}/checks`, {
    branch,
    drafts,
  })) as Job;
  for (;;) {
    if (job.status === "passed") return { status: job.status, jobId: job.id };
    if (job.status === "failed") {
      const failed = job.steps.find((step) => step.status === "failed");
      return {
        status: job.status,
        jobId: job.id,
        step: failed?.name,
        output: failed?.output?.slice(-4000),
      };
    }
    if (Date.now() + pauseMs > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
    job = (await api.get(`${repository(project)}/jobs/${job.id}`)) as Job;
  }
  return { status: job.status, jobId: job.id, next: "Call get_job until it has ended" };
}

/**
 * The checks a commit or a merge waits for (H7): their errors stop it, with what they wrote. Only
 * a failed `checks` step counts: a checkout or an install that failed, or checks still running
 * when the wait ends (a first install takes minutes), say nothing of the code, so they stop
 * nothing and the answer says the code was not verified.
 */
export async function gateOnChecks(
  api: Api,
  project: string,
  branch: string,
  { drafts, doing }: { drafts: boolean; doing: string },
) {
  const result = await checkDrafts(api, project, branch, {
    drafts,
    deadline: Date.now() + GATE_WAIT_MS,
  });
  if (result.status === "failed" && result.step === "checks") {
    throw new ApiError(
      `Not ${doing}: the checks of ${branch} failed. Fix these errors, then call again (skipChecks: true goes on anyway). ${result.output ?? ""}`,
    );
  }
  if (result.status === "passed") return { status: "passed", jobId: result.jobId };
  return {
    status: "not_verified",
    jobId: result.jobId,
    /** Whether the job is still going: one that ended failed on a step before the checks is not. */
    running: result.status !== "failed",
    reason:
      result.status === "failed"
        ? `The ${result.step ?? "job"} step failed before the checks could read the code: get_job ${result.jobId}`
        : `The checks were still running: get_job ${result.jobId}`,
  };
}

const EDITOR_READ_LIMIT = 100;

/**
 * The problems the editor shows in the TypeScript files a commit or a merge brings, and only
 * those: the errors of a file nobody touched are not the author's to fix, so they never stop
 * anything. The checks of the project do not see them (the rule about an effect outside a step is
 * the editor's own), so the gate reads them here. `committed` reads the files of the branch, not
 * its drafts.
 */
export async function editorProblemsOf(
  api: Api,
  project: string,
  branch: string,
  paths: string[],
  { committed }: { committed: boolean },
) {
  const errors: ReturnType<typeof problemsOf> extends (infer P)[]
    ? (P & { path: string })[]
    : never = [];
  const warnings: typeof errors = [];
  for (const path of paths.filter((one) => one.endsWith(".ts")).slice(0, EDITOR_READ_LIMIT)) {
    let text: string | undefined;
    if (committed) {
      const file = await orMissing<FileRead>(
        api.get(`${repository(project)}/file`, { branch, path }),
      );
      text = file && file.encoding === "utf-8" ? (file.content ?? undefined) : undefined;
    } else {
      text = (await readShown(api, project, branch, path))?.text;
    }
    if (text === undefined) continue;
    for (const problem of problemsOf(path, text)) {
      (problem.severity === "error" ? errors : warnings).push({ path, ...problem });
    }
  }
  return { errors, warnings };
}

/**
 * The routes a commit leaves open: those of the controllers it changes that are public now and
 * were guarded by `@ForKey()` or `@ForUser()` before, or are new and not guarded. Public is a
 * choice that stays allowed, so this only warns (test 14, D2): `call_route` adds the key itself,
 * so an AI would not see the open door otherwise.
 */
export async function openedRoutesOf(api: Api, project: string, branch: string, paths: string[]) {
  const warnings: { severity: "warning"; code: string; message: string; path: string }[] = [];
  for (const path of paths.filter((one) => one.endsWith(".controller.ts"))) {
    const now = await readShown(api, project, branch, path);
    if (!now) continue;
    const before = await orMissing<FileRead>(
      api.get(`${repository(project)}/file`, { branch, path }),
    );
    const accessBefore = new Map(
      (before?.content ? (readFile(path, before.content).routes ?? []) : []).map((route) => [
        `${route.method} ${route.route}`,
        route.access,
      ]),
    );
    for (const route of readFile(path, now.text).routes ?? []) {
      const was = accessBefore.get(`${route.method} ${route.route}`);
      if (route.access !== "public" || was === "public") continue;
      warnings.push({
        severity: "warning",
        code: "route-public",
        message:
          was === undefined
            ? `${route.method} ${route.route} has no @ForKey() or @ForUser(): anyone can call it, with no key`
            : `${route.method} ${route.route} was guarded and is public now: anyone can call it, with no key`,
        path,
      });
    }
  }
  return warnings;
}
