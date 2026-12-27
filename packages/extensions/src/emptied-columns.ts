import { fieldsOf, importsOf, partsIn, tokensOf } from "./source-tokens";

/**
 * What is wrong with the columns of a table of the extension that point at a row and are emptied when
 * it goes: one that may not be empty has PostgreSQL refuse to delete the person.
 */
export function emptiedColumnProblems(file: string, text: string): string[] {
  const { rest } = importsOf(tokensOf(text));
  const at = rest.findIndex((token, index) => token === "table" && rest[index + 1] === "(");
  const call = at < 0 ? undefined : partsIn(rest, at + 1);
  const columns = call?.parts[1] && fieldsOf(call.parts[1]);
  if (!call || !columns) return [];
  const extras = (call.parts[2] ?? []).join(" ");
  const keys = [...extras.matchAll(/\bprimaryKey \( \{ columns : \[([^\]]*)\]/g)].flatMap(
    ([, list = ""]) => [...list.matchAll(/\. (\w+)/g)].map(([, name = ""]) => name),
  );
  return [...columns].flatMap(([name, value]) => {
    const link = value.findIndex((token, index) => token === "link" && value[index + 1] === "(");
    const options = link < 0 ? undefined : partsIn(value, link + 1);
    if (!options?.parts[0]?.includes('"set null"')) return [];
    const after = value.slice(options.end);
    return after.includes("notNull") || after.includes("primaryKey") || keys.includes(name)
      ? [
          `${file}: ${name} is emptied when its person goes (set null), so it cannot be notNull() nor in a primary key: PostgreSQL would refuse to delete the person`,
        ]
      : [];
  });
}
