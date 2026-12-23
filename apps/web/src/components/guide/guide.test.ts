import { describe, expect, it } from "vitest";

import {
  anchorOf,
  anchorsOf,
  guideLinksFrom,
  imageOf,
  imagesOf,
  guidePage,
  headingLevelsOf,
  linksOf,
  sectionsOf,
} from "#src/components/guide/guide";
import { GUIDE_PAGES, type GuidePage } from "#src/components/guide/guide-pages";
import { HELP_OF } from "#src/components/guide/help-button";
import { LANGUAGE_CODES } from "#src/i18n/languages";

// The user guide in the console (#567): every page in every language, with the same sections, so
// that a help button lands on its section whatever the language shown.

const PAGES: GuidePage[] = ["README", ...GUIDE_PAGES];

describe("the user guide", () => {
  it.each(PAGES)("has %s in every language, with the sections of the English one", (page) => {
    const english = headingLevelsOf(page, "en");
    expect(english?.length).toBeGreaterThan(0);
    for (const language of LANGUAGE_CODES) {
      expect(headingLevelsOf(page, language), language).toEqual(english);
    }
  });

  it("names each section by the anchor GitHub gives it", () => {
    expect(anchorOf("Read a run")).toBe("read-a-run");
    expect(anchorOf("1. Create the project")).toBe("1-create-the-project");
    expect(anchorOf("Staging and Production")).toBe("staging-and-production");
    expect(sectionsOf("runs")).toContain("the-database");
  });

  it("keeps the anchors of English in a translation, section for section", () => {
    const french = guidePage("runs", "fr");

    expect(french.title).toBe("Runs et monitoring");
    expect(french.ids).toEqual(sectionsOf("runs"));
  });

  it("falls back on English for a language that has no translation", () => {
    expect(guidePage("runs", "xx").title).toBe("Runs and monitoring");
  });

  it.each(Object.entries(HELP_OF))("leads the help of %s to a section that exists", (_, help) => {
    expect([undefined, ...sectionsOf(help.page)]).toContain(help.section);
  });

  it("keeps each link between its pages in the console, to a section that exists", () => {
    for (const page of PAGES) {
      for (const language of LANGUAGE_CODES) {
        for (const href of linksOf(page, language)) {
          if (/^(https?:|mailto:)/.test(href)) continue;
          const link = guideLinksFrom(page, language)(href);
          expect(link, `${language}/${page}: ${href}`).toBeDefined();
          const [path, section] = href.replace(/\.md/, "").split("#");
          const target = new URL(path!, `https://guide/${page}`).pathname.slice(1);
          if (section !== undefined) {
            // Each language links by its own anchors, as GitHub reads them.
            const own = anchorsOf(target as GuidePage, language);
            expect(own, `${language}/${page}: ${href}`).toContain(section);
            expect(link?.hash, `${language}/${page}: ${href}`).toBe(
              sectionsOf(target as GuidePage)[own.indexOf(section)],
            );
          }
        }
      }
    }
  });

  it("has every image its pages show, in each language", () => {
    let shown = 0;
    for (const language of ["en", "fr"]) {
      for (const page of PAGES) {
        for (const src of imagesOf(page, language)) {
          shown += 1;
          expect(imageOf(page, language, src), `${language}/${page}: ${src}`).toBeDefined();
        }
      }
    }
    expect(shown).toBeGreaterThan(0);
  });
});
