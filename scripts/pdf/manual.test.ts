import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { assetPath, countPages, readManual, resolveLink } from "#scripts/pdf/manual";

const MANIFEST = {
  title: "T",
  subtitle: "S",
  footer: "F",
  contentsTitle: "C",
  contentsLead: "L",
  output: "t.pdf",
  chapters: ["01-first.md", "02-second.md"],
};

/** A `docs/pdf/<name>` folder with the given pages, as the build reads it. */
function manual(pages: Record<string, string>, manifest: object = MANIFEST) {
  const root = mkdtempSync(join(tmpdir(), "pdf-manual-"));
  const folder = join(root, "docs/pdf/architecture");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "manual.json"), JSON.stringify(manifest));
  for (const [file, text] of Object.entries(pages)) {
    writeFileSync(join(folder, file), text);
  }
  return { root, folder };
}

describe("readManual", () => {
  it("reads the listed chapters, in order, with their number and title", () => {
    const { folder } = manual({ "01-first.md": "# First\n\ntext", "02-second.md": "# Second\n" });
    const read = readManual(folder);
    expect(read.errors).toEqual([]);
    expect(read.chapters.map((chapter) => [chapter.id, chapter.number, chapter.title])).toEqual([
      ["ch-01", "01", "First"],
      ["ch-02", "02", "Second"],
    ]);
  });

  it("fails on a page the list leaves out", () => {
    const { folder } = manual({
      "01-first.md": "# First",
      "02-second.md": "# Second",
      "03-forgotten.md": "# Forgotten",
    });
    expect(readManual(folder).errors).toEqual([
      "03-forgotten.md is in the folder but not in manual.json",
    ]);
  });

  it("fails on a listed page that does not exist", () => {
    const { folder } = manual({ "01-first.md": "# First" });
    expect(readManual(folder).errors).toEqual([
      "02-second.md is in manual.json but does not exist",
    ]);
  });

  it("fails on a page without a title and on a name without a number", () => {
    const { folder } = manual(
      { "01-first.md": "no title here", "two.md": "# Two" },
      { ...MANIFEST, chapters: ["01-first.md", "two.md"] },
    );
    expect(readManual(folder).errors).toEqual([
      '01-first.md: no "# Title" line',
      "two.md: a chapter is named NN-name.md",
    ]);
  });
});

describe("resolveLink", () => {
  const chapters = [{ file: "02-the-single-image.md", id: "ch-02" }];

  it("turns a link to a chapter into an anchor", () => {
    expect(resolveLink("02-the-single-image.md", chapters)).toEqual({ href: "#ch-02" });
  });

  it("keeps the web and the anchors of the page", () => {
    expect(resolveLink("https://github.com/neithly-com/neithly-studio", chapters)).toEqual({
      href: "https://github.com/neithly-com/neithly-studio",
    });
    expect(resolveLink("#in-the-code", chapters)).toEqual({ href: "#in-the-code" });
  });

  it("refuses a file that a PDF cannot open", () => {
    expect(resolveLink("../../README.md", chapters)).toEqual({
      error: "link to ../../README.md: not a chapter of the manual, nor an address of the web",
    });
    expect(resolveLink("99-missing.md", chapters)).toHaveProperty("error");
  });
});

describe("assetPath", () => {
  it("finds a figure of the manual and an image of the docs, and nothing outside docs/", () => {
    const { root, folder } = manual({});
    mkdirSync(join(folder, "figures"));
    writeFileSync(join(folder, "figures/a.svg"), "<svg/>");
    mkdirSync(join(root, "docs/user/images"), { recursive: true });
    writeFileSync(join(root, "docs/user/images/b.webp"), "x");
    writeFileSync(join(root, "secret.txt"), "x");

    expect(assetPath(folder, "figures/a.svg")).toBe(join(folder, "figures/a.svg"));
    expect(assetPath(folder, "../../user/images/b.webp")).toBe(
      join(root, "docs/user/images/b.webp"),
    );
    expect(assetPath(folder, "figures/missing.svg")).toBeUndefined();
    expect(assetPath(folder, "../../../secret.txt")).toBeUndefined();
  });
});

describe("countPages", () => {
  it("counts the page objects of a PDF, not its page tree", () => {
    const pdf = Buffer.from(
      "<< /Type /Pages /Count 2 >> << /Type /Page >> << /Type/Page /Parent 1 >>",
    );
    expect(countPages(pdf)).toBe(2);
  });
});
