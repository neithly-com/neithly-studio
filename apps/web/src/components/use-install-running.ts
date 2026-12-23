import { useListJobs } from "#src/api/generated/api";

/**
 * Whether a job of the branch is still installing it (a commit starts one, its checks begin with
 * the install). Read as the checks badge does, which keeps the list fresh while a job runs.
 */
export function useInstallRunning(projectId: string, branch: string) {
  const jobs = useListJobs(projectId, { branch });
  return (jobs.data?.jobs ?? []).some(
    (job) =>
      (job.status === "queued" || job.status === "running") &&
      job.steps.some((step) => step.name === "install" && step.status !== "passed"),
  );
}
