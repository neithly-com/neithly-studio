/**
 * What `work` gives of files it reads by their path as it goes, such as those a file imports: run
 * again with each one it asked for, until it asks for none that was not read.
 */
export async function readAsNeeded<Value>(
  read: (path: string) => Promise<string | undefined>,
  work: (read: (path: string) => string | undefined) => Value,
): Promise<{ value: Value; files: ReadonlyMap<string, string | undefined> }> {
  const files = new Map<string, string | undefined>();
  for (;;) {
    const asked = new Set<string>();
    const value = work((path) => {
      if (!files.has(path)) asked.add(path);
      return files.get(path);
    });
    if (asked.size === 0) return { value, files };
    await Promise.all([...asked].map(async (path) => files.set(path, await read(path))));
  }
}
