import { ApiError, type Api } from "#src/api";
import { orAsked } from "#src/asking";
import { repository } from "#src/files";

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
 * say, or the job to follow when they take longer. `paths` keeps to
 * the drafts a commit takes; `jobId` waits for checks that run already.
 */
export async function checkDrafts(
  api: Api,
  project: string,
  branch: string,
  {
    deadline = Date.now() + CHECK_WAIT_MS,
    pauseMs = 3000,
    drafts = true,
    jobId,
    paths,
  }: {
    deadline?: number;
    pauseMs?: number;
    drafts?: boolean;
    jobId?: string | undefined;
    paths?: string[] | undefined;
  } = {},
) {
  let job = (await (jobId === undefined
    ? api.send("POST", `${repository(project)}/checks`, { branch, drafts, paths })
    : api.get(`${repository(project)}/jobs/${jobId}`))) as Job;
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
 * Commits or merges by `send`, once the checks of this very code passed (H7). The API holds a key to
 * them (ADR 0111): when it says they did not run, or run still, they are started or waited for, then
 * the call is made again. Those that failed stop it, with what they wrote; those that outlast the
 * wait (a first install takes minutes) give the job to follow. `asks`: what still holds it is asked
 * of the person of the key, and the answer says so.
 */
export async function onceChecked(
  api: Api,
  project: string,
  branch: string,
  { paths, doing, asks }: { paths?: string[]; doing: string; asks?: boolean | undefined },
  call: () => Promise<unknown>,
) {
  const send = () => orAsked(call);
  const checked = (jobId: string | undefined) =>
    checkDrafts(api, project, branch, {
      drafts: paths !== undefined,
      paths,
      deadline: Date.now() + GATE_WAIT_MS,
      jobId,
    });
  try {
    return await send();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Failed before this call: what they wrote is in their job, not in the refusal.
    const failed = error.refusal.warnings?.find((one) => one.kind === "checks_failed")?.jobId;
    if (failed !== undefined) {
      const { output = "" } = await checked(failed);
      throw new ApiError(
        `${error.message}. When the cause is not in the code, run_checks tries them anew${paths === undefined ? "" : " (drafts: true, with the same paths)"}. ${output}`,
        error.status,
        error.refusal,
      );
    }
    if (error.refusal.problem !== "checks_needed") throw error;
    const result = await checked(error.refusal.jobId);
    if (result.status === "passed" || (result.status === "failed" && asks)) return send();
    if (result.status === "failed") {
      throw new ApiError(
        result.step === "checks"
          ? `Not ${doing}: the checks of ${branch} failed. Fix these errors, then call again. ${result.output ?? ""}`
          : `Not ${doing}: the ${result.step ?? "first"} step failed before the checks could read the code (get_job ${result.jobId}). Call again once the cause is gone: run_checks tries them anew. ${result.output ?? ""}`,
      );
    }
    throw new ApiError(
      `Not ${doing} yet: the checks of ${branch} are still running. Call get_job ${result.jobId} until it has ended, then call again.`,
    );
  }
}
