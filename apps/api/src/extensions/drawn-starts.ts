import { indexProject } from "@repo/element-index";
import { startsOf } from "@repo/extensions/starts";
import { type InstalledExtension, readExtensionFile } from "@repo/extensions/store";

import { messageOf } from "#src/projects/background";

/** The most a workflow file may weigh to be read for the preview: a larger one is only named. */
export const MAX_DRAWN_KB = 50;

type Written = Parameters<typeof startsOf>[0][number] & { stored: InstalledExtension };

/**
 * What a workflow of an extension is drawn as in the preview: its steps, when the reader of the
 * editor understood every statement, else null and the console names it without drawing it. Nothing
 * is run, and a file too large, missing or unreadable (a failed read included) is null too.
 */
export function drawingOf(
  stored: InstalledExtension,
  file: string,
  warn: (message: string) => void,
) {
  try {
    const text = readExtensionFile(stored, file);
    if (text === undefined || new TextEncoder().encode(text).length > MAX_DRAWN_KB * 1024) {
      return null;
    }
    // The reader knows an extension workflow by its place in a package: the name there is only a
    // stand-in, the steps do not depend on it.
    const found = indexProject([{ path: `packages/preview--read/${file}`, text }]).elements.find(
      (each) => each.kind === "extension-workflow",
    );
    return found?.kind === "extension-workflow" ? (found.drawn ?? null) : null;
  } catch (error) {
    warn(`The workflow ${file} could not be read for the preview: ${messageOf(error)}`);
    return null;
  }
}

/** The events and the workflows of all that is written, each workflow with what it is drawn as. */
export function drawnStarts(written: readonly Written[], warn: (message: string) => void) {
  const each = written.map((entry) => {
    const { events, workflows } = startsOf([entry]);
    return {
      events,
      workflows: workflows.map((workflow) => ({
        ...workflow,
        drawn: drawingOf(entry.stored, workflow.file, warn),
      })),
    };
  });
  return {
    events: each.flatMap(({ events }) => events),
    workflows: each.flatMap(({ workflows }) => workflows),
  };
}
