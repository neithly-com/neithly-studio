/**
 * The events of an extension (`*.event.ts`, ADR 0097), read from their text without running it: the
 * text shown, and whether a release changes what an event carries. A run reads the content of the
 * event that started it again each time it resumes, so an event only ever gains optional fields.
 */

import { brokenContent, exportedCall, isMadeAlike, ownImport } from "./exported-call";
import { sizeProblem, tokensOf } from "./source-tokens";

/** The point of an application that takes the events of an extension. */
export const EVENTS_POINT = "workflow.events@1";

/** The point of an application whose engine an extension runs a workflow of the project through. */
export const CALL_POINT = "workflow.call@1";

/** The folder of a package where the tool keeps what a release dropped and the project still uses. */
export const KEPT_IN_PACKAGE = "kept/";

/** The name of an event, that of its file: `payment-received`. */
export const eventName = (file: string) =>
  file.slice(file.lastIndexOf("/") + 1).replace(/\.event\.ts$/, "");

/** An event says a few fields: past this, its file is refused rather than read. */
export const MAX_EVENT_KB = 50;

/** What a `*.event.ts` says, as far as its text tells: none when it exports no `event(…)` of two. */
function readEvent(text: string) {
  const call = exportedCall(text, "event");
  return call?.more.length === 0 ? call : undefined;
}

/** The text an event is shown by; none when it is not written there as a string. */
export function eventLabel(text: string): string | undefined {
  return readEvent(text)?.label;
}

/**
 * What is wrong with the file of an event, if anything: it says its whole content itself, so that
 * what a release changes of it is all in that file, and that the file can be kept alone.
 */
export function eventFileProblem(file: string, text: string): string | undefined {
  const size = sizeProblem(file, text, MAX_EVENT_KB, "an event");
  if (size !== undefined) return size;
  const own = ownImport(text);
  return own === undefined
    ? undefined
    : `${file}: it imports ${own}, and an event says its whole content in its own file`;
}

/**
 * What a new text of an event breaks for the runs and the workflows that read it as it was: a field
 * by its name, or `content` for the whole; nothing when it only gains optional fields.
 */
export function brokenEvent(before: string, after: string): string | undefined {
  const was = readEvent(before);
  const now = readEvent(after);
  if (!was || !now) {
    return tokensOf(before).join(" ") === tokensOf(after).join(" ") ? undefined : "content";
  }
  return isMadeAlike(was, now) ? brokenContent(was.content, now.content) : "content";
}
