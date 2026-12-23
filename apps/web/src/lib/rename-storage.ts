/** The keys the console wrote before the rename to Neithly Studio begin with this. */
const OLD_prefix = /^nocode(?=[.:])/;

/**
 * Gives what the browser kept under the old name its new one, once, before anything reads it: the
 * preferences, the key of Local, the saved views. A value already under the new name is newer.
 */
export function renameStorage(storage: Storage) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)!);
  for (const key of keys) {
    if (!OLD_prefix.test(key)) continue;
    const renamed = key.replace(OLD_prefix, "neithly-studio");
    try {
      if (storage.getItem(renamed) === null) storage.setItem(renamed, storage.getItem(key)!);
      storage.removeItem(key);
    } catch {
      // A full storage keeps the old entry: the console starts without it.
    }
  }
}
