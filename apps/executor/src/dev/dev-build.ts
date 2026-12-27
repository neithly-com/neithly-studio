import { TURBO_CONCURRENCY } from "#src/dev/turbo-concurrency";

/**
 * The command that builds the applications of a Dev deploy, a few at a time (see
 * `TURBO_CONCURRENCY`: with thirty applications, ten at once pushed the host into swap).
 */
export function devBuildArgs(appIds: string[]): string[] {
  return [
    "turbo",
    "run",
    "build",
    ...appIds.map((id) => `--filter=${id}`),
    TURBO_CONCURRENCY,
    "--output-logs=errors-only",
  ];
}
