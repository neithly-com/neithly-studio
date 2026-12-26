import { describe, expect, it } from "vitest";

import { misplacedNames, relativeImports, sharedImports } from "./imports";
import { withSharedImports } from "./links";
import { sharedBy } from "./shared-by";

describe("the extensions a file imports", () => {
  it("names each with what the code takes from it", () => {
    const text = `import { route, optional } from "@neithly-com/sdk";
import { sendMail as send, type Mail } from "#extensions/neithly-com/mail";
import * as scope from '#extensions/ada/scope';
import groups, { teams } from "#extensions/ada/groups";
export { invoice } from "#extensions/ada/billing";
import type { Person } from "#extensions/ada/people";

const chat = optional("#extensions/ada/chat");
export default route.get("/a", async () => {
  await chat?.post(scope.of(groups));
  return chat?.last();
});
`;
    expect(sharedImports(text)).toEqual([
      { id: "neithly-com/mail", optional: false, names: ["sendMail", "Mail"] },
      { id: "ada/scope", optional: false, names: ["of"] },
      { id: "ada/groups", optional: false, names: ["teams", "default"] },
      { id: "ada/billing", optional: false, names: ["invoice"] },
      { id: "ada/people", optional: false, names: ["Person"] },
      { id: "ada/chat", optional: true, names: ["post", "last"] },
    ]);
  });

  it("reads what an optional one is taken apart into, and an import made in a call", () => {
    expect(
      sharedImports(
        `const { post } = optional("#extensions/ada/chat") ?? {};\nconst b = await import("#extensions/ada/b");`,
      ),
    ).toEqual([
      { id: "ada/b", optional: false, names: [] },
      { id: "ada/chat", optional: true, names: ["post"] },
    ]);
  });

  it("leaves out a comment, a string and the optional of another library", () => {
    expect(
      sharedImports(`// import { a } from "#extensions/ada/a";
/* optional("#extensions/ada/b") */
const slash = /["'/*]/;
const url = "https://example.com"; const x = z.optional("#extensions/ada/c");
`),
    ).toEqual([]);
  });

  it("reads the same once installed", () => {
    const text = `import { sendMail } from "#extensions/neithly-com/mail";
import { optional } from "@neithly-com/sdk";
const chat = optional("#extensions/ada/chat");
sendMail(chat?.last());
`;
    const installed = withSharedImports("src/send.route.ts", text);
    expect(installed).toBe(`import { sendMail } from "@repo/neithly-com--mail/public";
import { optional } from "@neithly-com/sdk";
const chat = optional("#extensions/ada/chat", extensionLinks);
sendMail(chat?.last());

import { extensionLinks } from "../extension-links";
`);
    expect(sharedImports(installed)).toEqual(sharedImports(text));
    expect(withSharedImports("a.ts", text)).toContain(`from "./extension-links"`);
  });

  it("finds a name that no import holds, or that goes inside an extension", () => {
    expect(
      misplacedNames(`const name = "#extensions/ada/a";
import { b } from "#extensions/ada/b/src/b";
import { c } from "#extensions/c";
import { d } from "#extensions/ada/d";
const e = optional("#extensions/ada/e");
`),
    ).toEqual(["#extensions/ada/a", "#extensions/ada/b/src/b", "#extensions/c"]);
  });

  it("gives the files a file imports", () => {
    expect(relativeImports(`import "./a";\nexport * from "../b";\nimport c from "c";`)).toEqual([
      "./a",
      "../b",
    ]);
  });
});

describe("what an extension shares", () => {
  const files = {
    "public.ts": `import { client } from "./src/client";
export { send as sendMail } from "./src/send";
export type { Mail } from "./src/send";
export * from "./src/format";
/** Who it comes from. */
export const sender: string = client.sender;
export async function last(count: number, options: { all?: boolean } = {}): Promise<{ id: string }[]> {
  return client.last({ count, ...options });
}
export class Letters { to = "" }
const hidden = 1;
export { hidden as shown };
`,
    "src/client.ts": `export const client = { sender: "a", last: async () => [] };`,
    "src/send.ts": `import type { Person } from "./person";
export type Mail = { to: Person; subject: string };
export const send = async (mail: Mail) => {
  const inside = 1;
};
`,
    "src/person.ts": `export interface Person { id: string }`,
    "src/format.ts": `export const format = (text: string) => text.trim();\nexport default 1;`,
  };

  it("is what public.ts exports, wherever it is written", () => {
    expect([...sharedBy(files)!.keys()].toSorted()).toEqual([
      "Letters",
      "Mail",
      "format",
      "last",
      "sendMail",
      "sender",
      "shown",
    ]);
    expect(sharedBy({ "src/a.ts": "export const a = 1;" })).toBeUndefined();
  });

  const changed = (path: keyof typeof files, from: string, to: string) => {
    expect(files[path]).toContain(from);
    const before = sharedBy(files)!;
    const after = sharedBy({ ...files, [path]: files[path].replace(from, to) })!;
    return [...before.keys()].filter((name) => before.get(name) !== after.get(name));
  };

  it("changes with how it is called, not with what it does", () => {
    expect(changed("public.ts", "count: number", "count: string")).toEqual(["last"]);
    expect(changed("public.ts", "{ id: string }[]", "{ id: number }[]")).toEqual(["last"]);
    expect(changed("public.ts", "client.last({ count, ...options })", "client.last()")).toEqual([]);
    expect(changed("src/send.ts", "const inside = 1;", "const inside = 2;")).toEqual([]);
    expect(changed("src/format.ts", "text.trim()", "text")).toEqual([]);
    expect(changed("public.ts", "/** Who it comes from. */", "// Who.")).toEqual([]);
  });

  it("changes with the types it is written with, in other files too", () => {
    expect(changed("src/person.ts", "id: string", "id: number").toSorted()).toEqual([
      "Mail",
      "sendMail",
    ]);
  });
});
