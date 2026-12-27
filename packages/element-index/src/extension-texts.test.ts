import { describe, expect, it } from "vitest";

import { indexProject, isIndexSource } from "./index";

const at = "packages/ada--tools";
const node = (name: string) => ({
  path: `${at}/src/hash.node.ts`,
  text: `import { field, node } from "@repo/extension-sdk";
export default node(${name}, { description: "Hides it", input: { word: field("Word", z.string()) } }, () => 1);
`,
});
const file = (path: string, content: unknown) => ({
  path: `${at}/${path}`,
  text: typeof content === "string" ? content : JSON.stringify(content),
});
const read = (...files: { path: string; text: string }[]) => {
  const found = indexProject(files).elements.find((element) => element.kind === "node");
  return { label: found?.label, does: found?.description, fields: found?.fieldLabels };
};

describe("the texts of the nodes of an extension", () => {
  it("are those of its locales/, by the text its code writes", () => {
    const fr = { Hash: "Hacher", "Hides it": "Le cache", Word: "Mot", screen: { title: "Titre" } };
    expect(read(node(`"Hash"`), file("locales/fr.json", fr))).toEqual({
      label: { en: "Hash", fr: "Hacher" },
      does: { en: "Hides it", fr: "Le cache" },
      fields: { word: { en: "Word", fr: "Mot" } },
    });
  });

  it("are those of its events too", () => {
    const paid = {
      path: `${at}/src/paid.event.ts`,
      text: `import { event } from "@repo/extension-sdk";
export default event("Paid", { id: z.string() });
`,
    };
    const { elements } = indexProject([paid, file("locales/fr.json", { Paid: "Payé" })]);
    expect(elements).toMatchObject([{ kind: "event", label: { en: "Paid", fr: "Payé" } }]);
  });

  it("are those of its workflows too (#2195)", () => {
    const thank = {
      path: `${at}/src/thank.workflow.ts`,
      text: `import { workflow } from "@repo/extension-sdk";
export default workflow("Thank", { every: "hour" }, () => 1);
`,
    };
    const { elements } = indexProject([thank, file("locales/fr.json", { Thank: "Remercier" })]);
    expect(elements).toMatchObject([
      { kind: "extension-workflow", label: { en: "Thank", fr: "Remercier" } },
    ]);
  });

  it("stay as written for who reads the language of the author", () => {
    const files = [
      node(`"Hacher"`),
      file("package.json", { "neithly-studio": { language: "fr" } }),
      file("locales/en.json", { Hacher: "Hash" }),
    ];
    expect(read(...files).label).toEqual({ en: "Hash", fr: "Hacher" });
  });

  it("are shown as written when a file of translations cannot be read", () => {
    for (const broken of ["{", "null", "[]", `{ "Hash": 1 }`]) {
      expect(read(node(`"Hash"`), file("locales/fr.json", broken)).label).toEqual({
        en: "Hash",
        fr: "Hash",
      });
    }
  });

  it("are read from the package of an extension, and of nothing else", () => {
    expect(isIndexSource(`${at}/locales/fr.json`)).toBe(true);
    expect(isIndexSource(`${at}/package.json`)).toBe(true);
    expect(isIndexSource("packages/db/package.json")).toBe(false);
  });
});
