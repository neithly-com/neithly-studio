import type extension from "./extension";

// Written once: it gives `settings` its type in every handler. No project receives this file.
declare module "@neithly-com/sdk" {
  interface Register {
    extension: typeof extension;
  }
}
