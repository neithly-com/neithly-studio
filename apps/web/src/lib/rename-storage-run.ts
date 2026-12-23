import { renameStorage } from "#src/lib/rename-storage";

// Imported first by main.tsx: some modules read the storage as they load.
for (const kind of ["localStorage", "sessionStorage"] as const) {
  try {
    renameStorage(window[kind]);
  } catch {
    // A browser that refuses the storage has kept nothing to take over.
  }
}
