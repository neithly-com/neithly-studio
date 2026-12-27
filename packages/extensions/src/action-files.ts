/**
 * The actions of an extension on a person (`*.action.ts`, ADR 0100), read from their text without running
 * them. What the console shows of them comes from the application, which runs them: here, only what is
 * wrong is said to the author, before the application would cut a sentence.
 */

import { providerName } from "./short-writing";
import { fieldsOf, partsIn, stringOf, tokensOf } from "./source-tokens";

/** The point of an application that takes the actions of an extension on a person. */
export const PERSON_ACTION_POINT = "api.person-action@1";

/** The longest each text may be, as the SDK cuts it (`person/texts.ts`). */
const MAX_NAME = 60;
const MAX_LINE = 200;
const MAX_LINES = 5;

/** What an action says, by language: undefined for what is not written as a string. */
export type ActionText = {
  file: string;
  name: readonly string[] | undefined;
  /** The name of its address in the application, made of its text in English. */
  key: string | undefined;
  /** The sentences of `allows` and `keeps`, each in its languages. */
  lines: Record<"allows" | "keeps", readonly (readonly string[])[]>;
};

/** `"Text"`, or `{ en: "Text", fr: "Texte" }`: the English first. */
function textsOf(tokens: readonly string[] | undefined) {
  if (tokens === undefined) return undefined;
  const one = stringOf(tokens);
  if (one !== undefined) return [one];
  const labels = fieldsOf(tokens);
  const said = [stringOf(labels?.get("en")), stringOf(labels?.get("fr"))];
  return said.flatMap((text) => text ?? []).length === 2
    ? said.flatMap((text) => text ?? [])
    : undefined;
}

/** The sentences of a list; one made by the code, that cannot be read, is left out. */
function linesOf(tokens: readonly string[] | undefined) {
  if (tokens?.[0] !== "[") return [];
  return (partsIn(tokens, 0)?.parts ?? []).flatMap((part) => {
    const texts = textsOf(part);
    return texts === undefined ? [] : [texts];
  });
}

/** The value of a key of the options of an action, whatever the others hold. */
function optionOf(options: readonly string[] | undefined, key: string) {
  const parts = options?.[0] === "{" ? partsIn(options, 0)?.parts : undefined;
  return parts?.find(([name, colon]) => name === key && colon === ":")?.slice(2);
}

/** What `export default action("…", { on, allows, keeps }, …)` says. */
export function readAction(file: string, text: string): ActionText {
  const tokens = tokensOf(text);
  const at = tokens.findIndex(
    (token, index) =>
      token === "export" &&
      tokens[index + 1] === "default" &&
      tokens[index + 2] === "action" &&
      tokens[index + 3] === "(",
  );
  const [name, options] = (at < 0 ? undefined : partsIn(tokens, at + 3))?.parts ?? [];
  const said = textsOf(name);
  return {
    file,
    name: said,
    key: said?.[0] === undefined ? undefined : providerName(said[0]),
    lines: {
      allows: linesOf(optionOf(options, "allows")),
      keeps: linesOf(optionOf(options, "keeps")),
    },
  };
}

/** What is wrong with the actions of an extension, one line each. */
export function actionProblems(actions: readonly ActionText[]): string[] {
  const keys = new Map<string, string>();
  return actions.flatMap(({ file, name, key, lines }) => {
    if (name === undefined) {
      return [`${file}: no export default action("…", { on }, …), its name written as a string`];
    }
    const problems: string[] = [];
    if (!key) problems.push(`${file}: the name of an action needs a letter from a to z in English`);
    const same = key ? keys.get(key) : undefined;
    if (same !== undefined) problems.push(`${file}: ${same} has an action of the same name`);
    else if (key) keys.set(key, file);
    if (name.some((text) => text.length > MAX_NAME)) {
      problems.push(`${file}: the name of an action has ${MAX_NAME} characters at most`);
    }
    for (const [option, said] of Object.entries(lines)) {
      if (said.length > MAX_LINES) {
        problems.push(`${file}: ${option} has ${MAX_LINES} sentences at most`);
      }
      if (said.flat().some((text) => text.length > MAX_LINE)) {
        problems.push(`${file}: a sentence of ${option} has ${MAX_LINE} characters at most`);
      }
    }
    return problems;
  });
}
