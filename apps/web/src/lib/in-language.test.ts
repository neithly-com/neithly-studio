import { describe, expect, it } from "vitest";

import { describedIn, inLanguage } from "#src/lib/in-language";

// The one rule for the texts an extension translates (ADR 0100, 0099): its translation in the
// language shown, else what its author wrote, never the English of the console.

describe("a text of an extension in the language shown", () => {
  it("is its translation when it has one, else what its author wrote", () => {
    expect(inLanguage("Groups", { fr: "Groupes" }, "fr")).toBe("Groupes");
    expect(inLanguage("Groups", { fr: "Groupes" }, "en")).toBe("Groups");
    expect(inLanguage("Groupes", { en: "Groups" }, "de")).toBe("Groupes");
    expect(inLanguage("Groups", undefined, "fr")).toBe("Groups");
  });

  it("takes the language of the console when none is given", () => {
    // The tests show the console in French.
    expect(inLanguage("Groups", { fr: "Groupes" })).toBe("Groupes");
    expect(inLanguage("Groups", { en: "Groups" })).toBe("Groups");
  });
});

describe("the description of an extension", () => {
  it("is that of the first that has one, and none when none has", () => {
    const plain = { description: "Plain." };
    expect(describedIn(undefined, { description: null }, plain)).toBe("Plain.");
    expect(describedIn({ description: null }, undefined)).toBeNull();
    expect(describedIn()).toBeNull();
  });

  it("is written in the language shown when it has a translation for it", () => {
    const said = {
      description: "Keeps teams.",
      descriptions: { en: "Keeps the teams.", fr: "Garde." },
    };
    expect(describedIn(said)).toBe("Garde.");
    expect(describedIn({ description: "Keeps teams.", descriptions: { en: "Keeps." } })).toBe(
      "Keeps teams.",
    );
  });
});
