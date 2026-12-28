// The official extensions the e2e adds to a project, taken from their own public repository at one
// commit: what the registry of the tests signs is what a project really receives, never a copy kept
// here that would drift. The fake GitHub serves the archive (it alone reads codeload.github.com);
// move the commit to test a newer version.

export const OFFICIAL_REPOSITORY = "neithly-com/neithly-studio-extensions";
/**
 * A commit of `main` whose screens are written as a project formats them: the tool formats the files
 * it adds, so screens signed otherwise are hidden as modified.
 */
export const OFFICIAL_COMMIT = "8a3775ad5eeac50dd374d4d56be2644e80a756be";

/** The path of the archive of that commit, on codeload.github.com as on the fake GitHub. */
export const OFFICIAL_ARCHIVE = `/${OFFICIAL_REPOSITORY}/tar.gz/${OFFICIAL_COMMIT}`;
