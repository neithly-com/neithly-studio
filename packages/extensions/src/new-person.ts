/**
 * The workflow « New person » of a project (ADR 0100, #2002): the one row that every way to sign
 * in adds to the table of the people, written once by the tool and then the project's own.
 */

/** The fields every sign-in extension sends, whatever it is: the engine refuses any other (#1953). */
export const NEW_PERSON_FIELDS = ["email", "name"] as const;

/** The slug the extensions call, `engine.callWorkflow("new-person", …)`. */
export const NEW_PERSON_SLUG = "new-person";

/** Where the table of the people is, as the workflow writes to it. */
export type PeopleTable = {
  /** The name the table is exported by from `@repo/db`: `usersTable`. */
  export: string;
  /** The key of each column in the table: `email: "mail"` when the column of the e-mail is `mail`. */
  columns: Partial<Record<(typeof NEW_PERSON_FIELDS)[number], string>>;
  /** The key of the column that identifies a row, which the workflow answers. */
  id: string;
};

/** The fields without which a row of a person cannot be written: the name is kept when the table has a place for it. */
const REQUIRED_FIELDS = ["email"] as const;

/**
 * The fields the table has no column for and the workflow cannot do without, or none: the add is
 * refused with them named, since a sign-up could not be written. The name is left out when the
 * table has no column for it: the workflow still takes it, as every sign-in sends it.
 */
export function missingFields(columns: Readonly<Record<string, string | undefined>>) {
  return REQUIRED_FIELDS.filter((field) => columns[field] === undefined);
}

const identifier = /^(?!__proto__$)[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The file of the workflow, for the table of the people. It adds the row of the person and answers its
 * id; a column that the table requires and the workflow does not fill is the developer's to add.
 */
export function newPersonSource(table: PeopleTable) {
  const names = [table.export, table.id, ...Object.values(table.columns)];
  const bad = names.find((name) => !identifier.test(name));
  if (bad !== undefined) throw new Error(`${bad} is not a name the workflow can write`);
  // A field with no column in the table is taken and left: the name has no place in every table.
  const values = NEW_PERSON_FIELDS.flatMap((field) => {
    const column = table.columns[field];
    return column === undefined ? [] : [`${column}: input.${field}`];
  });
  return `import { Inject } from "@nestjs/common";
import { type Db, ${table.export} } from "@repo/db";
import { Step } from "@repo/workflow";
import { z } from "zod";

import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

/** What every way to sign in sends: the engine refuses any other field, \`role\` included. */
export const newPersonInput = z.object({ email: z.string().email(), name: z.string().min(1) });
type Input = z.output<typeof newPersonInput>;

/**
 * Adds the row of a person, and answers its id. Written once by the tool, then yours: fill here the
 * columns your table requires, and anything a new person starts with.
 */
@Workflow({
  slug: ${JSON.stringify(NEW_PERSON_SLUG)},
  name: "New person",
  trigger: { type: "http" },
  input: newPersonInput,
})
export class NewPersonWorkflow implements WorkflowRun<Input> {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: Input) {
    return this.add(input);
  }

  @Step()
  async add(input: Input) {
    const [created] = await this.db
      .insert(${table.export})
      .values({ ${values.join(", ")} })
      .returning({ id: ${table.export}.${table.id} });
    if (!created) throw new Error("${table.export}: the row was not written");
    return created;
  }
}
`;
}

/**
 * The fields an extension sends to the workflow, read from its code without running it: the keys of
 * the object it gives `callWorkflow("new-person", { … })`. A call whose input is not a literal
 * object says nothing, and so is not checked.
 */
export function sentFields(text: string) {
  const call = new RegExp(
    `callWorkflow\\(\\s*["'\\x60]${NEW_PERSON_SLUG}["'\\x60]\\s*,\\s*\\{`,
    "g",
  );
  const found = new Set<string>();
  for (const match of text.matchAll(call)) {
    for (const key of topKeys(text, match.index + match[0].length)) found.add(key);
  }
  return [...found];
}

/** The fields the workflow takes: the keys of its `input: z.object({ … })`, or the common ones. */
export function declaredFields(workflow: string | undefined) {
  // The schema the tool writes (`newPersonInput = z.object(…)`), or one written in the decorator.
  const open = workflow?.match(/(?:\binput:|\bnewPersonInput\s*=)\s*z\s*\.object\(\s*\{/);
  if (workflow === undefined || open === null || open === undefined) return [...NEW_PERSON_FIELDS];
  return topKeys(workflow, (open.index ?? 0) + open[0].length);
}

/**
 * The keys at the first level of an object literal whose `{` is just before `from`. Strings and
 * comments are not read: a key written there would be taken for one.
 */
function topKeys(text: string, from: number) {
  const keys: string[] = [];
  let depth = 1;
  let word = "";
  for (let at = from; at < text.length && depth > 0; at++) {
    const char = text.charAt(at);
    if (depth === 1 && /[A-Za-z0-9_$]/.test(char)) {
      word += char;
      continue;
    }
    // A key is a word at the first level, after `{` or `,`, followed by `:`, `,` or the closing `}`.
    if (word !== "") {
      const next = text.slice(at).trimStart().charAt(0);
      const before = text
        .slice(0, at - word.length)
        .trimEnd()
        .slice(-1);
      if ((before === "{" || before === ",") && (next === ":" || next === "," || next === "}")) {
        keys.push(word);
      }
      word = "";
    }
    if ("{([".includes(char)) depth++;
    else if ("})]".includes(char)) depth--;
  }
  return keys;
}
