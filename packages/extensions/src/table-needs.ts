import { z } from "zod";

import { keptAs, optionalTargets, typeOptionsAt } from "./brought-type";
import { fieldsOf, importedFile, importsOf, partsIn, stringOf, tokensOf } from "./source-tokens";
import { unreadAsks } from "./unread-asks";

/**
 * What an extension asks of the tables of a project (ADR 0100), read from its text without running
 * it: the types it brings (`tableType`, in a `*.type.ts`) and the columns it asks for beside them
 * (`users.with`).
 */

/** The first version of the tool that matches the tables of a project to what an extension asks. */
export const TABLE_TYPES_SINCE = "2026.12.27";

/** The points of a project that take what an extension asks of its tables. */
export const TABLE_POINTS = [
  { id: "db.types@1", operation: "type", since: TABLE_TYPES_SINCE },
  { id: "db.people@1", operation: "people", since: TABLE_TYPES_SINCE },
] as const;

/** The type the tool brings, for the table of the people of a project. */
export const USERS = "users";

/**
 * The kinds of data that can be asked for, by the function of Drizzle that writes them: those the
 * tool can add to a table of the project itself.
 */
export const NEED_KINDS = [
  "boolean",
  "date",
  "doublePrecision",
  "integer",
  "numeric",
  "text",
  "timestamp",
  "uuid",
  "varchar",
] as const;

const NEED_NAME = /^[a-z][A-Za-z0-9]*$/;
const TYPE_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** A column an extension asks for: the name its code gives it, and what the person who matches it reads. */
export const needSchema = z.object({
  name: z.string().regex(NEED_NAME),
  label: z.string().min(1).max(200),
  /** `link` for the identifier of a row, that of the table `to` has. */
  kind: z.enum([...NEED_KINDS, "link"]),
  /** What a `link` points at: `users`, a type of the extension by its name, or `self`, its own table. */
  to: z.string().regex(TYPE_NAME).optional(),
  optional: z.literal(true).optional(),
  unique: z.literal(true).optional(),
  ignoreCase: z.literal(true).optional(),
});
export type TableNeed = z.infer<typeof needSchema>;

/** What a type an extension brings says of itself, in its plan as in the lock. */
export const typeFields = {
  label: z.string().min(1).max(200),
  /** For one table of the project, or for as many as it wants. */
  unique: z.boolean(),
  /** A project may have no table of this type: adding the extension does not ask for one. */
  optional: z.literal(true).optional(),
  columns: z.array(needSchema),
};

/** The name of a type, that of its file: `groups` for `src/groups.type.ts`. */
export const typeName = (file: string) =>
  file.slice(file.lastIndexOf("/") + 1).replace(/\.type\.ts$/, "");

/** A type as the project names it, with the extension that brings it: two of one name stay apart. */
export const typeKey = (extension: string, name: string) => `${extension}:${name}`;

const FROM_TABLE = /^"(?:@neithly-com\/sdk|@repo\/extension-sdk)\/table"#(\w+)$/;
const FROM_DRIZZLE = /^"drizzle-orm\/pg-core"#(\w+)$/;

/** The names a file gives the functions of the SDK it asks with, which it may import under another. */
export function sdkNames(imports: ReadonlyMap<string, string>) {
  const local = (name: string) =>
    [...imports].find(([, from]) => FROM_TABLE.exec(from)?.[1] === name)?.[0];
  return { users: local("users"), tableType: local("tableType"), column: local("column") };
}

/** Where a file opens each call `name(…)` or `name.with(…)` of the SDK, a method of the same name aside. */
export function callsOf(tokens: readonly string[], name: string | undefined, method?: string) {
  if (name === undefined) return [];
  return tokens.flatMap((token, at) => {
    if (token !== name || tokens[at - 1] === ".") return [];
    const open = method === undefined ? at + 1 : at + 3;
    const called = method === undefined || (tokens[at + 1] === "." && tokens[at + 2] === method);
    return called && tokens[open] === "(" ? [{ at, open }] : [];
  });
}

/** Whether a file asks for columns of another table than that of the people: `groups.with({ … })`. */
const asksElsewhere = (tokens: readonly string[], { users, column }: ReturnType<typeof sdkNames>) =>
  column !== undefined &&
  tokens.some(
    (token, at) =>
      token === "with" &&
      tokens[at - 1] === "." &&
      tokens[at - 2] !== users &&
      tokens[at + 1] === "(" &&
      partsIn(tokens, at + 1)?.parts[0]?.includes(column) === true,
  );

export type AskedColumns = { file: string; columns: TableNeed[] };
export type BroughtType = AskedColumns & { label: string; unique: boolean; optional?: true };

/** The files of an extension that may ask, each with the names it imports. */
export const filesRead = (files: Readonly<Record<string, string>>) =>
  Object.entries(files).flatMap(([file, text]) => {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) return [];
    const tokens = tokensOf(text);
    const { names, rest } = importsOf(tokens);
    return [{ file, tokens, names, rest, sdk: sdkNames(names) }];
  });

/** What each file calls the tables it can point at, for the columns that hold an identifier. */
export function targetsIn(read: ReturnType<typeof filesRead>) {
  const targets = new Map<string, string>();
  for (const { file, rest, sdk } of read) {
    for (const { at } of callsOf(rest, sdk.users, "with")) {
      targets.set(`${file}#${keptAs(rest, at)}`, USERS);
    }
    for (const { at } of callsOf(rest, sdk.tableType)) {
      targets.set(`${file}#${keptAs(rest, at)}`, typeName(file));
    }
  }
  return targets;
}

/** What an extension asks of the tables of a project, and what could not be read, one line each. */
export function tableNeedsOf(files: Readonly<Record<string, string>>): {
  types: BroughtType[];
  /** The columns asked of the table of the people: one entry per `users.with`. */
  users: AskedColumns[];
  problems: string[];
} {
  const problems: string[] = [];
  const read = filesRead(files);
  const targets = targetsIn(read);
  const optional = optionalTargets(read);

  const types: BroughtType[] = [];
  const users: AskedColumns[] = [];
  for (const each of read) {
    const { file, names, rest, sdk } = each;
    problems.push(...unreadAsks(each, targets, optional));
    const columnsOf = (object: readonly string[] | undefined) => {
      const fields = object && fieldsOf(object);
      if (!fields) {
        problems.push(
          `${file}: the columns it asks for are not written there as { name: column(…) }`,
        );
        return [];
      }
      return [...fields].flatMap(([name, value]) => {
        const need = needOf(name, value, { file, names, column: sdk.column, targets });
        if (typeof need !== "string") return [need];
        problems.push(`${file}: ${need}`);
        return [];
      });
    };
    for (const { open } of callsOf(rest, sdk.users, "with")) {
      users.push({ file, columns: columnsOf(partsIn(rest, open)?.parts[0]) });
    }
    if (asksElsewhere(rest, sdk)) {
      problems.push(
        `${file}: only users.with can be asked for columns: add them to the type itself`,
      );
    }
    const brought = callsOf(rest, sdk.tableType);
    const [call] = brought;
    if (!call) continue;
    if (!file.endsWith(".type.ts") || brought.length > 1 || !TYPE_NAME.test(typeName(file))) {
      problems.push(
        `${file}: a type of a table is alone in a file named after it, in lowercase words joined by dashes: groups.type.ts`,
      );
      continue;
    }
    const said = typeOptionsAt(rest, call.open);
    if (!said) {
      problems.push(
        `${file}: a type of a table is written tableType("Groups", { unique: true, columns: { … } }), its name as a string and unique as true or false`,
      );
      continue;
    }
    if (said.optional !== undefined && (said.optional !== "true" || !said.unique)) {
      problems.push(
        `${file}: optional is true or left out, and only beside unique: true: a type for several tables may have none already`,
      );
      continue;
    }
    types.push({
      file,
      label: said.label,
      unique: said.unique,
      ...(said.optional ? { optional: true as const } : {}),
      columns: columnsOf(said.columns),
    });
  }
  const seen = new Map<string, string>();
  for (const { file } of types) {
    const other = seen.get(typeName(file));
    if (other) problems.push(`${file} and ${other} would be one type: give one another name`);
    seen.set(typeName(file), file);
  }
  problems.push(...askedTwice(users));
  return { types, users, problems };
}

/** One name asked of the people twice names one column of the project: it is asked in the same way. */
function askedTwice(users: readonly AskedColumns[]) {
  const first = new Map<string, { file: string; said: string }>();
  return users.flatMap(({ file, columns }) =>
    columns.flatMap((need) => {
      const said = JSON.stringify(need);
      const before = first.get(need.name);
      if (!before) first.set(need.name, { file, said });
      return before === undefined || before.said === said
        ? []
        : [`${file}: ${need.name} is asked otherwise in ${before.file}: share one users.with`];
    }),
  );
}

/** A column asked for, from the tokens of `column("E-mail", text(), { unique: true })`, or what is wrong. */
function needOf(
  name: string,
  value: readonly string[],
  where: {
    file: string;
    names: ReadonlyMap<string, string>;
    column: string | undefined;
    targets: ReadonlyMap<string, string>;
  },
): TableNeed | string {
  const call = value[0] === where.column && value[1] === "(" ? partsIn(value, 1) : undefined;
  const [label, builder, options] = call?.parts ?? [];
  const text = stringOf(label);
  if (!NEED_NAME.test(name) || !text || !builder || call?.end !== value.length - 1) {
    return `${name} is written column("E-mail", text(), { optional: true }), its label as a string`;
  }
  const kind = kindOf(builder, where);
  if (kind === undefined) {
    return `${name} asks for ${builder.join("")}: write one of ${NEED_KINDS.map((each) => `${each}()`).join(", ")}, self() or link(), with nothing after it`;
  }
  const said = options === undefined ? new Map<string, readonly string[]>() : fieldsOf(options);
  const flags = ["optional", "unique", "ignoreCase"];
  const known =
    said && [...said].every(([key, is]) => flags.includes(key) && is.join("") === "true");
  if (!known)
    return `${name}: its options are optional, unique and ignoreCase, each true or left out`;
  if (said.has("ignoreCase") && kind.kind !== "text" && kind.kind !== "varchar") {
    return `${name}: ignoreCase is for a text`;
  }
  return {
    name,
    label: text,
    ...kind,
    ...Object.fromEntries(flags.filter((flag) => said.has(flag)).map((flag) => [flag, true])),
  };
}

/** The kind of data of `text()`, or what `self()` and `people.link()` point at. */
function kindOf(
  builder: readonly string[],
  { file, names, targets }: Parameters<typeof needOf>[2],
): Pick<TableNeed, "kind" | "to"> | undefined {
  const [called = "", next] = builder;
  const open = next === "." && builder[2] === "link" ? 3 : 1;
  if (builder[open] !== "(" || partsIn(builder, open)?.end !== builder.length - 1) return undefined;
  const source = names.get(called);
  if (open === 3) {
    const to = targets.get(targetOf(file, called, source));
    return to === undefined ? undefined : { kind: "link", to };
  }
  if (FROM_TABLE.exec(source ?? "")?.[1] === "self") return { kind: "link", to: "self" };
  const kind = NEED_KINDS.find((each) => each === FROM_DRIZZLE.exec(source ?? "")?.[1]);
  return kind && { kind };
}

/** Where what a file calls `local` is made: there, or in the file it imports it from. */
export function targetOf(file: string, local: string, source: string | undefined) {
  const [from = "", name = ""] = source?.split("#") ?? [];
  return source === undefined
    ? `${file}#${local}`
    : `${importedFile(file, stringOf([from]) ?? "")}#${name}`;
}
