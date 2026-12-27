/**
 * How many tasks turbo runs at once in the executor: its default is ten. A typecheck, a lint or a
 * build of a project with many applications took every core and the memory of the container (a
 * check of 24 packages reached its 4.5 GiB limit and the kernel killed one). Two at a time keep
 * the host responsive; the tasks still overlap their waits on disk and install.
 */
export const TURBO_CONCURRENCY = "--concurrency=2";
