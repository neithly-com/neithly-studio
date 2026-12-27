// `Extensions` is declared in `../index`, where `extension add` adds to it: see `Register`.
import type { Extensions } from "../index";

/* oxlint-disable typescript/no-explicit-any -- what is not there has no type to say */

/** What is passed to it: its functions, at any depth, have parameters of any type. */
type AbsentValue =
  | ((...args: any[]) => any)
  | { [name: string]: AbsentValue }
  | readonly AbsentValue[]
  | string
  | number
  | bigint
  | boolean
  | symbol
  | object
  | null
  | undefined;

/**
 * A function of an extension that is not there, as the links of a project type it. It takes
 * anything, as `any` would, but gives a type to the parameters of a callback: they have none of
 * their own in the code of an author, whose folder knows the other extension.
 */
export type AbsentFunction = (...args: AbsentValue[]) => any;

/* oxlint-enable typescript/no-explicit-any */

/**
 * Another extension that this one does without: what its `public.ts` shares, or `undefined` where it
 * is not installed.
 *
 * ```ts
 * const mail = optional("#extensions/neithly-com/mail");
 * await mail?.sendMail({ to, subject, text });
 * ```
 *
 * Write its name there as it is: the tool reads it to announce it, and links it when it is there. It
 * is absent in the tests of an extension, unless the test replaces it.
 */
export function optional<const N extends keyof Extensions>(name: N): Extensions[N] | undefined;
/** As the tool writes it in a project, with the links it keeps beside the extension. */
export function optional<const N extends string, L extends Record<N, unknown>>(
  name: N,
  links: L,
): L[N];
export function optional(name: string, links: Record<string, unknown> = {}) {
  return links[name];
}
