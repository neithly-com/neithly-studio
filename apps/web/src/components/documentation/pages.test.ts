import { describe, expect, it } from "vitest";

import {
  docPagesOf,
  isDocPage,
  pageOf,
  pagePathOf,
  pageTextOf,
} from "#src/components/documentation/pages";

// The pages of a project's documentation (#566).

describe("the pages of the documentation", () => {
  it("are the README at the root and the Markdown files of docs/, the README first", () => {
    expect(
      docPagesOf([
        "docs/setup.md",
        "apps/api/README.md",
        "README.md",
        "docs/guides/deploy.md",
        "docs/logo.png",
        "notes.md",
      ]),
    ).toEqual(["README.md", "docs/guides/deploy.md", "docs/setup.md"]);
    expect(isDocPage("docs/A.MD")).toBe(true);
  });

  it("name a new page after its title", () => {
    expect(pagePathOf("Getting started")).toBe("docs/getting-started.md");
    expect(pagePathOf("  Démarrer l'API !  ")).toBe("docs/demarrer-l-api.md");
    expect(pagePathOf("¿¡ !")).toBeUndefined();
    expect(pageTextOf(" Getting started ")).toBe("# Getting started\n");
  });

  it("follow a link to another page from the folder of the page", () => {
    expect(pageOf("docs/index.md", "setup.md")).toBe("docs/setup.md");
    expect(pageOf("docs/guides/deploy.md", "../setup.md#install")).toBe("docs/setup.md");
    expect(pageOf("README.md", "docs/setup.md")).toBe("docs/setup.md");
    expect(pageOf("docs/guides/deploy.md", "/README.md")).toBe("README.md");
    expect(pageOf("docs/index.md", "./a/./b.md")).toBe("docs/a/b.md");
  });

  it("leave a web address, an anchor, another file or a way above the root to the browser", () => {
    expect(pageOf("docs/index.md", "https://example.com/a.md")).toBeUndefined();
    expect(pageOf("docs/index.md", "#install")).toBeUndefined();
    expect(pageOf("docs/index.md", "logo.png")).toBeUndefined();
    expect(pageOf("README.md", "../outside.md")).toBeUndefined();
  });
});
