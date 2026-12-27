import { expect, it } from "vitest";

import { translate } from "./translate";

it("gives the translation, else the English, else the text of the author", () => {
  const translations = { en: { Titel: "Title" }, fr: { Title: "Titre" } };
  expect(translate("Title", translations)).toEqual({ en: "Title", fr: "Titre" });
  expect(translate("Other", translations)).toEqual({ en: "Other", fr: "Other" });
  // A German author who translated into English only.
  expect(translate("Titel", translations, "de")).toEqual({ en: "Title", fr: "Title" });
  expect(translate("Anders", translations, "de")).toEqual({ en: "Anders", fr: "Anders" });
});

it("gives the author's own words to who reads their language, not the English", () => {
  expect(translate("Titre", { en: { Titre: "Title" } }, "fr")).toEqual({
    en: "Title",
    fr: "Titre",
  });
});

it("takes no translation from what every object has", () => {
  expect(translate("constructor", { fr: {} })).toEqual({ en: "constructor", fr: "constructor" });
});
