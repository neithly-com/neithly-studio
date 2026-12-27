/**
 * The command that builds the applications of a Dev deploy. turbo runs ten builds at once by
 * default; with thirty applications that took all the cores and pushed the host into swap. Two
 * at a time keep it responsive, and the builds still overlap their waits on disk and install.
 */
export function devBuildArgs(appIds: string[]): string[] {
  return [
    "turbo",
    "run",
    "build",
    ...appIds.map((id) => `--filter=${id}`),
    "--concurrency=2",
    "--output-logs=errors-only",
  ];
}
