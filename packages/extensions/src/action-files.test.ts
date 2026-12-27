import { describe, expect, it } from "vitest";

import { readAction } from "./action-files";
import { buildPlans } from "./build";

// The actions of an extension on a person (ADR 0100), read from their text.

const LINK = `import { action } from "@neithly-com/sdk";
import { people } from "../people";

export default action(
  { en: "Create an access link", fr: "Créer un lien d'accès" },
  { on: people, allows: ["It works once."], keeps: [{ en: "The password.", fr: "Le mot de passe." }] },
  async ({ row, db }) => ({ copy: await createLink(db, row.id, { keeps: ["nothing"] }) }),
);
`;
const build = (files: Record<string, string>) => {
  const { plans, problems } = buildPlans({ id: "acme/login", targets: ["nestjs"] }, files);
  const hooks = plans[0]?.plan.operations.filter(({ op }) => op === "hook");
  return { hooks, problems };
};
const named = (name: string, options = "{ on: people }") =>
  `export default action(${name}, ${options}, () => {});\n`;

describe("the actions of an extension on a person", () => {
  it("are read in both languages, without what the handler holds", () => {
    expect(readAction("src/link.action.ts", LINK)).toEqual({
      file: "src/link.action.ts",
      name: ["Create an access link", "Créer un lien d'accès"],
      key: "create-an-access-link",
      lines: { allows: [["It works once."]], keeps: [["The password.", "Le mot de passe."]] },
    });
  });

  it("plug into a point of their own, beside what the extension says of a person", () => {
    const status = `export default hook.personStatus(({ person }) => ({ status: person.id }));\n`;
    expect(build({ "src/link.action.ts": LINK, "src/person.hook.ts": status })).toEqual({
      hooks: [
        { op: "hook", at: "api.person-status@1", file: "src/person.hook.ts" },
        { op: "hook", at: "api.person-action@1", file: "src/link.action.ts" },
      ],
      problems: [],
    });
  });

  it.each([
    ["a name made by the code", named("NAME"), "its name written as a string"],
    ["a name with one language", named(`{ fr: "Lien" }`), "its name written as a string"],
    ["a name with no letter", named(`"→"`), "needs a letter from a to z"],
    ["a name too long", named(`"${"a".repeat(61)}"`), "60 characters at most"],
    [
      "a sentence too long",
      named(`"Link"`, `{ on: people, allows: ["${"a".repeat(201)}"] }`),
      "a sentence of allows has 200 characters at most",
    ],
    [
      "too many sentences",
      named(`"Link"`, `{ on: people, keeps: [${`"a", `.repeat(6)}] }`),
      "keeps has 5 sentences at most",
    ],
  ])("are refused with %s", (_, text, problem) => {
    expect(build({ "src/link.action.ts": text }).problems).toEqual([
      expect.stringContaining(problem),
    ]);
  });

  it("come with one hook that says what the extension knows: a second is named", () => {
    const status = `export default hook.personStatus(() => ({ status: "Known" }));\n`;
    expect(build({ "src/a.hook.ts": status, "src/b.hook.ts": status }).problems).toEqual([
      "src/b.hook.ts: src/a.hook.ts says already what the extension knows of a person",
    ]);
  });

  it("are refused when two have the same name, which names each", () => {
    expect(
      build({ "src/a.action.ts": named(`"New link"`), "src/b.action.ts": named(`"New link!"`) })
        .problems,
    ).toEqual(["src/b.action.ts: src/a.action.ts has an action of the same name"]);
  });
});
