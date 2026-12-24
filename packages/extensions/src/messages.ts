/**
 * The messages of adding and removing that the console says in its own words (#1730). The API
 * sends each as an English sentence, which the MCP and the command line print as it is, with its
 * code and values beside it (`said`), which the console translates. Sentence and code come from one
 * template here: the plans and the dependencies keep gathering plain sentences.
 */

export type Message =
  | { code: "neededBy"; needers: string[]; needed: string }
  | { code: "brokenPlan"; extension: string }
  | { code: "missingPackage"; package: string; extension: string }
  | { code: "noDatabase" };

const SCHEMA = "packages/db/src/schema.ts";

export function messageText(message: Message): string {
  switch (message.code) {
    case "neededBy": {
      const one = message.needers.length === 1;
      return `${message.needers.join(", ")} ${one ? "needs" : "need"} ${message.needed}: remove ${one ? "it" : "them"} first, or together`;
    }
    case "brokenPlan":
      return `The plan of ${message.extension} is not valid`;
    case "missingPackage":
      return `The catalog of pnpm-workspace.yaml has no ${message.package}, which ${message.extension} needs`;
    case "noDatabase":
      return `The project has no ${SCHEMA}: add the database to it first`;
  }
}

const NEEDED_BY = /^(.+) (?:needs|need) (\S+): remove (?:it|them) first, or together$/;
const BROKEN_PLAN = /^The plan of (.+) is not valid$/;
const MISSING_PACKAGE = /^The catalog of pnpm-workspace\.yaml has no (\S+), which (.+) needs$/;

/** What a sentence of the server says, when it is one of these. */
export function readMessage(text: string): Message | undefined {
  const needed = NEEDED_BY.exec(text);
  if (needed) return { code: "neededBy", needers: needed[1]!.split(", "), needed: needed[2]! };
  const plan = BROKEN_PLAN.exec(text);
  if (plan) return { code: "brokenPlan", extension: plan[1]! };
  const missing = MISSING_PACKAGE.exec(text);
  if (missing) return { code: "missingPackage", package: missing[1]!, extension: missing[2]! };
  if (text === messageText({ code: "noDatabase" })) return { code: "noDatabase" };
  return undefined;
}

/** The sentences among `texts` that carry a code, each with it. */
export function saidOf(texts: readonly string[]): { text: string; message: Message }[] {
  return texts.flatMap((text) => {
    const message = readMessage(text);
    return message ? [{ text, message }] : [];
  });
}
