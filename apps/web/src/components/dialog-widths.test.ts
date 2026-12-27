import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>(["./**/*.tsx", "!./**/*.test.tsx"], {
  eager: true,
  query: "?raw",
  import: "default",
});

// The width of a dialog is its `size` (`DialogShell`: standard or large). The working windows and
// the screens that are not a form keep their own, and are listed: a new dialog is not added here,
// it takes a size.
const own = new Set([
  "./branch-conflicts.tsx",
  "./changes-dialog.tsx",
  "./command-palette.tsx",
  "./dev-deployment.tsx",
  "./disk/disk-alert.tsx",
  "./environment-outage.tsx",
  "./extension-screens/screen-panels.tsx",
  "./guide/guide-image.tsx",
  "./guide/guide-search-dialog.tsx",
  "./job-dialog.tsx",
  "./problems/problems-menu.tsx",
]);

/** The `className` of each `<DialogShell` or `<FormDialog` of a file, up to its closing `>` (not the `>` of an arrow). */
function dialogOpenings(code: string) {
  return [...code.matchAll(/<(?:DialogShell|FormDialog)\b[\s\S]*?(?<!=)>/g)].map((m) => m[0]);
}

describe("the width of a dialog", () => {
  it("is set by its size, not by a class of its own", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const own_width = /(?:^|[\s"'`:])(?:max-w-|w-\[|w-(?:full|fit|\d))/;
    const offenders = Object.entries(sources)
      .filter(([file]) => !own.has(file))
      .filter(([, code]) => dialogOpenings(code).some((opening) => own_width.test(opening)))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it("is only left to a working window that still exists", () => {
    for (const file of own) {
      expect(Object.keys(sources), file).toContain(file);
    }
  });
});
