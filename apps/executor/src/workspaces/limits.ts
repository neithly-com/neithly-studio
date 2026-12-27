import { MIGRATIONS } from "#src/workspaces/migration-files";

/** The largest file the editor gets: larger ones are refused. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/**
 * The largest file whose bytes the console gets, to show an image or download a file: more than
 * the editor's, as a binary file is not typed in. Sent in base64, a third larger.
 */
export const MAX_RAW_BYTES = 20 * 1024 * 1024;

/**
 * The largest zip of a branch the console downloads (« Télécharger le code »): a generated
 * project weighs less than a megabyte, its images and fixtures aside. Sent in base64 as well.
 */
export const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;

/** The most files a migrations job commits at once: drizzle-kit writes two per migration. */
export const MAX_MIGRATION_FILES = 1000;

/** What the element index reads of a branch: its element files and modules, each this small. */
export const INDEX_LIMITS = { files: 2000, bytes: 512 * 1024 };
/** The most paths the list of a branch's files gives: the palette's, not a copy of the repository. */
export const FILES_LIMIT = 20_000;
/**
 * How far back the index looks for where the version of each workflow started (ADR 0022): the
 * last commits that touched a workflow file, and of those, the last ones of each file.
 */
export const HISTORY_LIMITS = { commits: 500, perFile: 50, bytes: INDEX_LIMITS.bytes };
/** How far back the code of a version is looked for, and how many files are read at a time. */
export const SOURCE_LIMITS = { commits: 2000, bytes: INDEX_LIMITS.bytes, batch: 100 };
/** The indexes kept, by project and commit: a commit's index never changes. */
export const KEPT_INDEXES = 32;
/**
 * What a search reads of a branch: its text files, each up to 1 MiB, the first 5,000 by path and
 * 32 MiB in all. A larger file is rarely code, and a project past these is left partly unread.
 */
export const SEARCH_LIMITS = { files: 5000, bytes: 1024 * 1024, total: 32 * 1024 * 1024 };
/** The most lines a search finds: past them it says there are more. */
export const SEARCH_RESULTS = 2000;
/**
 * How many times an application of Dev may stop before it answers /health once deployed: one stop
 * may be a moment (a port still held), three in a row are a start that fails.
 */
export const START_STOPS = 3;

/** How long a search has to match, the start of its process included. */
export const SEARCH_TIMEOUT_MS = 5000;
/** How much of a text a NUL byte makes it binary in, as git and the editor read it. */
export const BINARY_PREFIX = 8000;

/**
 * What the comparison of two branches lists (ADR 0029): enough commits and files for a page to
 * show, with their totals; every migration the target lacks, read as a migrations job reads them.
 */
export const COMPARE_LIMITS = {
  commits: 250,
  files: 1000,
  migrations: { folder: MIGRATIONS, files: MAX_MIGRATION_FILES, bytes: MAX_FILE_BYTES },
};

/** The replays of migrations kept: one for each merge request a person has before them. */
export const REPLAYS = 50;

/** The most commits listed of those a branch alone has, before its deletion (K32). */
export const OWN_COMMITS = 50;
