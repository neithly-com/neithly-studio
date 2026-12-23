import type { Lock } from "../lock";
import { nestjsSocket } from "./nestjs";

/**
 * How an application of a kind is linked to its extensions: the files that list them, from the lock
 * file, or why it cannot be. `read` gives a file of the project as the changes so far leave it.
 */
export type Socket = (
  lock: Lock,
  folder: string,
  read: (path: string) => string | undefined,
) => { files: { path: string; content: string }[]; problem?: string };

/** The sockets, by the id of the kind: one without a socket takes no extension. */
export const SOCKETS: Readonly<Record<string, Socket>> = { nestjs: nestjsSocket };

/**
 * The kind of the applications the lock file names. It keeps none, as NestJS is the only one that
 * has ever had a socket: with a second one, the lock file has to say it.
 */
export const LOCKED_KIND = "nestjs";
