import { type ChildProcess } from "node:child_process";

import { Isolation } from "#src/isolation";
import { type Fix } from "#src/migrations/migration-fix";
import { type Blocker } from "#src/migrations/migration-trial";

/**
 * A step of a job: an exit code other than 0 is an answer (it failed), not an error. It may tell
 * `live` what its command writes as it comes, which the job shows until the step ends; then the
 * output it resolves with takes its place.
 */
export type StepRun = (live: Live) => Promise<{ exitCode: number; output: string }>;

/** Hears what a step's command writes as it comes. */
export type Live = (text: string) => void;

/** A language server of a project: counted once asked for, its process known once it runs. */
export type LanguageServerSlot = { server: ChildProcess | undefined; kind: "typescript" | "lint" };

/**
 * How a language server starts: what its account runs once the session has its slot (finding
 * TypeScript's binary, installing a guest's tools), then its program in its folder.
 */
export type ServerCommand = {
  start: (account: Awaited<ReturnType<Isolation["account"]>>) => Promise<{
    program: string;
    args: string[];
    cwd: string;
    env: Record<string, string>;
  }>;
};

/** A folder of `apps/`, as the editor names the application of a guest's language server. */
export const APP_FOLDER = /^(?!\.)[A-Za-z0-9._-]{1,100}$/;

/** A fix with the blocker it answers: what writes its part of the SQL needs the type. */
export type Fill = { fix: Fix; blocker: Extract<Blocker, { column: string }> };

export type WrittenFile = { path: string; content: string };
