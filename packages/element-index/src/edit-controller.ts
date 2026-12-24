import type { SyntaxNode } from "@lezer/common";

import type { TextChange } from "./edit";
import { applyChanges, guarded } from "./edit";
import { ensureImports } from "./edit-imports";
import { indentOf, Refusal, refuse, Writer } from "./edit-writer";
import { classes, decoratorSettings } from "./read-file";
import { handledRoutes, normalRoute, pathOf } from "./routes";
import { say } from "./say";
import { children } from "./syntax";

/**
 * What the editor writes in a controller (the organigram of a route): the documentation of a
 * route for Swagger, what it reads, its removal, and a new route. A route is named by its method
 * and its path as the index reads them (`GET /clients`), which an edit does not move.
 */
export type ControllerEdit =
  /** `@ApiOperation({ summary, description })`; both undefined takes the decorator off. */
  | {
      kind: "route-doc";
      route: string;
      summary?: string | undefined;
      description?: string | undefined;
    }
  /** The body of an empty route answers with the rows of a table, in the order of a column. */
  | { kind: "route-read"; route: string; table: string; orderBy?: string | undefined }
  | { kind: "route-remove"; route: string }
  /** A route with its method; with `crud`, the five routes of a table. */
  | {
      kind: "route-new";
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      path: string;
      table?: string | undefined;
      crud?: boolean | undefined;
    };

export const isControllerEdit = (edit: { kind: string }): edit is ControllerEdit =>
  edit.kind.startsWith("route-");

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const PATH = /^[\w\-/:.]*$/;
const SWAGGER = "@nestjs/swagger";
const COMMON = "@nestjs/common";

/** The names a write needs from each module, imported once the write is made. */
const needed = new WeakMap<Writer, Map<string, Set<string>>>();
function ensureImport(writer: Writer, name: string, module: string) {
  const modules = needed.get(writer) ?? new Map<string, Set<string>>();
  needed.set(writer, modules);
  modules.set(module, (modules.get(module) ?? new Set()).add(name));
}
const writeImports = (writer: Writer) => {
  for (const [module, names] of needed.get(writer) ?? []) ensureImports(writer, [...names], module);
};

const quoted = (text: string) => JSON.stringify(text);

/** The route an edit names, with its method and the class that holds it. */
function routeOf(writer: Writer, name: string) {
  const found = handledRoutes(writer.path, writer.source).find(
    ({ route }) => `${route.method} ${route.route}` === name,
  );
  return found ?? refuse(say("controller.gone"));
}

/** The decorator `name` of a method, if it has one. */
const decoratorOf = (member: SyntaxNode, name: string, writer: Writer) =>
  member.getChildren("Decorator").find((decorator) => {
    const callee = decorator.getChild("CallExpression")?.firstChild;
    return callee?.name === "VariableName" && writer.source.of(callee) === name;
  });

function writeDoc(writer: Writer, edit: Extract<ControllerEdit, { kind: "route-doc" }>) {
  const { member } = routeOf(writer, edit.route);
  const existing = decoratorOf(member, "ApiOperation", writer);
  const said = [
    edit.summary === undefined || edit.summary === ""
      ? undefined
      : `summary: ${quoted(edit.summary)}`,
    edit.description === undefined || edit.description === ""
      ? undefined
      : `description: ${quoted(edit.description)}`,
  ].filter((part) => part !== undefined);
  if (existing) {
    const call = existing.getChild("CallExpression");
    const object = call?.getChild("ArgList")?.getChild("ObjectExpression");
    const keys = [...writer.source.properties(object).keys()];
    if (
      !object ||
      object.getChildren("Property").length !== keys.length ||
      keys.some((key) => key !== "summary" && key !== "description")
    ) {
      refuse(say("controller.docInCode"));
    }
    if (said.length === 0) {
      // The decorator goes with its line.
      const line = writer.lineAt(existing.from);
      writer.change(line.from, Math.min(writer.text.length, line.to + 1), "");
      return;
    }
    writer.change(existing.from, existing.to, `@ApiOperation({ ${said.join(", ")} })`);
    return;
  }
  if (said.length === 0) return;
  const first = member.getChildren("Decorator")[0] ?? member;
  const indent = indentOf(writer.lineAt(first.from).text);
  writer.change(first.from, first.from, `@ApiOperation({ ${said.join(", ")} })\n${indent}`);
  ensureImport(writer, "ApiOperation", SWAGGER);
}

/** The first controller class of the file: its body, its prefix and its methods. */
function controllerOf(writer: Writer) {
  for (const declared of classes(writer.source)) {
    const controller = decoratorSettings(declared.decorators, "Controller", writer.source);
    if (controller && declared.body) {
      return { body: declared.body, prefix: pathOf(controller.call, writer.source) ?? "" };
    }
  }
  return refuse(say("controller.noController"));
}

/** Makes sure the controller holds the database as `db`, imported: its constructor, or one added. */
function ensureDb(writer: Writer, body: SyntaxNode) {
  ensureImport(writer, "Db", "@repo/db");
  const constructor = body
    .getChildren("MethodDeclaration")
    .find(
      (method) =>
        writer.source.of(method.getChild("PropertyDefinition") ?? method) === "constructor",
    );
  if (!constructor) {
    const open = body.firstChild as SyntaxNode;
    const indent = `${indentOf(writer.lineAt(body.from).text)}${writer.unit}`;
    writer.change(open.to, open.to, `\n${indent}constructor(private readonly db: Db) {}\n`);
    return;
  }
  const list = constructor.getChild("ParamList");
  if (!list) return refuse(say("controller.noDb"));
  if (/\bdb\s*:\s*Db\b/.test(writer.source.of(list))) return;
  const close = list.lastChild as SyntaxNode;
  const empty = children(list).length === 0;
  writer.change(close.from, close.from, `${empty ? "" : ", "}private readonly db: Db`);
}

/** Whether a body does nothing yet: no statement, or `return [];`, `return {};`, `return null;`. */
function isEmptyBody(writer: Writer, block: SyntaxNode) {
  const statements = children(block);
  if (statements.length === 0) return true;
  const [only] = statements;
  return (
    statements.length === 1 &&
    only?.name === "ReturnStatement" &&
    /^return\s*(\[\s*\]|\{\s*\}|null|undefined)?\s*;?$/.test(writer.source.of(only))
  );
}

function writeRead(writer: Writer, edit: Extract<ControllerEdit, { kind: "route-read" }>) {
  const { member, body } = routeOf(writer, edit.route);
  const block = member.getChild("Block");
  if (!block || !isEmptyBody(writer, block)) refuse(say("controller.bodyNotEmpty"));
  for (const name of [edit.table, edit.orderBy ?? "x"]) {
    if (!IDENTIFIER.test(name)) refuse(say("controller.notIdentifier", { name }));
  }
  const indent = indentOf(writer.lineAt(member.from).text);
  const order = edit.orderBy === undefined ? "" : `.orderBy(${edit.table}.${edit.orderBy})`;
  writer.change(
    block.from,
    block.to,
    `{\n${indent}${writer.unit}return this.db.select().from(${edit.table})${order};\n${indent}}`,
  );
  ensureDb(writer, body);
  ensureImport(writer, edit.table, "@repo/db");
}

function removeRoute(writer: Writer, edit: Extract<ControllerEdit, { kind: "route-remove" }>) {
  const { member } = routeOf(writer, edit.route);
  const first = member.getChildren("Decorator")[0] ?? member;
  const from = writer.lineAt(first.from).from;
  let to = member.to;
  // The line break after it, and the blank line that set it apart.
  while (writer.text[to] === "\n" && to < member.to + 2) to += 1;
  writer.change(from, to, "");
}

const camel = (text: string) =>
  text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part, index) =>
      index === 0 ? part.toLowerCase() : part[0]?.toUpperCase() + part.slice(1),
    )
    .join("");

/** The methods of a table as five routes: the code, as a developer would write them. */
function crudOf(table: string, path: string, names: Set<string>) {
  const base = path.replace(/\/+$/, "");
  const byId = `${base}/:id`.replace(/^\//, "");
  const unique = (name: string) => {
    let candidate = name;
    for (let count = 2; names.has(candidate); count += 1) candidate = `${name}${count}`;
    names.add(candidate);
    return candidate;
  };
  const plain = base.replace(/^\//, "");
  const word = camel(plain) || "item";
  return [
    `@Get(${quoted(plain)})\nasync ${unique(`list${word[0]?.toUpperCase()}${word.slice(1)}`)}() {\nreturn this.db.select().from(${table});\n}`,
    `@Get(${quoted(byId)})\nasync ${unique(`read${word[0]?.toUpperCase()}${word.slice(1)}`)}(@Param("id") id: string) {\nconst [row] = await this.db.select().from(${table}).where(eq(${table}.id, id)).limit(1);\nif (!row) throw new NotFoundException();\nreturn row;\n}`,
    `@ForKey()\n@Post(${quoted(plain)})\nasync ${unique(`create${word[0]?.toUpperCase()}${word.slice(1)}`)}(@Body() body: typeof ${table}.$inferInsert) {\nconst [row] = await this.db.insert(${table}).values(body).returning();\nreturn row;\n}`,
    `@ForKey()\n@Patch(${quoted(byId)})\nasync ${unique(`update${word[0]?.toUpperCase()}${word.slice(1)}`)}(@Param("id") id: string, @Body() body: Partial<typeof ${table}.$inferInsert>) {\nconst [row] = await this.db.update(${table}).set(body).where(eq(${table}.id, id)).returning();\nif (!row) throw new NotFoundException();\nreturn row;\n}`,
    `@ForKey()\n@Delete(${quoted(byId)})\nasync ${unique(`remove${word[0]?.toUpperCase()}${word.slice(1)}`)}(@Param("id") id: string) {\nconst [row] = await this.db.delete(${table}).where(eq(${table}.id, id)).returning();\nif (!row) throw new NotFoundException();\nreturn row;\n}`,
  ];
}

function newRoute(writer: Writer, edit: Extract<ControllerEdit, { kind: "route-new" }>) {
  const { body, prefix } = controllerOf(writer);
  if (!PATH.test(edit.path)) refuse(say("controller.badPath"));
  if (edit.table !== undefined && !IDENTIFIER.test(edit.table)) {
    refuse(say("controller.notIdentifier", { name: edit.table }));
  }
  const taken = new Set(
    handledRoutes(writer.path, writer.source).map(({ route }) => `${route.method} ${route.route}`),
  );
  const names = new Set(
    body
      .getChildren("MethodDeclaration")
      .map((method) => writer.source.of(method.getChild("PropertyDefinition") ?? method)),
  );
  const verb = edit.method[0] + edit.method.slice(1).toLowerCase();
  const methods: string[] = [];
  const decorators = new Set<string>([verb]);
  if (edit.crud === true && edit.table !== undefined) {
    methods.push(...crudOf(edit.table, edit.path, names));
    for (const name of ["Get", "Param", "Post", "Patch", "Delete", "Body", "NotFoundException"]) {
      decorators.add(name);
    }
  } else {
    const name = (() => {
      let candidate = camel(`${edit.method} ${edit.path}`) || edit.method.toLowerCase();
      for (let count = 2; names.has(candidate); count += 1) candidate = `${candidate}${count}`;
      return candidate;
    })();
    methods.push(
      `@${verb}(${quoted(edit.path.replace(/^\//, ""))})\nasync ${name}() {\nreturn null;\n}`,
    );
  }
  // A route the controller already has would never answer: Express takes the first.
  for (const method of methods) {
    const decorator = /^(?:@ForKey\(\)\n)?@(\w+)\("([^"]*)"\)/.exec(method);
    if (!decorator) continue;
    const route = `${decorator[1]?.toUpperCase()} ${normalRoute(prefix, decorator[2] ?? "")}`;
    if (taken.has(route)) refuse(say("controller.taken", { route }));
    taken.add(route);
  }
  const indent = `${indentOf(writer.lineAt(body.from).text)}${writer.unit}`;
  const written = methods
    .map((method) => {
      let depth = 0;
      return method
        .split("\n")
        .map((line) => {
          if (line.startsWith("}")) depth -= 1;
          const out = `${indent}${writer.unit.repeat(Math.max(depth, 0))}${line}`;
          if (line.endsWith("{")) depth += 1;
          return out;
        })
        .join("\n");
    })
    .join("\n\n");
  const close = body.lastChild as SyntaxNode;
  const empty = children(body).length === 0;
  writer.change(close.from, close.from, `${empty ? "" : "\n"}${written}\n`);
  for (const name of decorators) ensureImport(writer, name, COMMON);
  if (edit.table !== undefined && edit.crud === true) {
    ensureDb(writer, body);
    ensureImport(writer, edit.table, "@repo/db");
    ensureImport(writer, "eq", "drizzle-orm");
    ensureImport(writer, "ForKey", "#src/apps/api-key.guard");
  }
}

/** Writes an edit of a controller in the text of its file; or why it cannot be written. */
export function editController(
  path: string,
  text: string,
  edit: ControllerEdit,
): { changes: TextChange[] } | { refused: string } {
  try {
    const writer = new Writer(path, text);
    if (edit.kind === "route-doc") writeDoc(writer, edit);
    else if (edit.kind === "route-read") writeRead(writer, edit);
    else if (edit.kind === "route-remove") removeRoute(writer, edit);
    else newRoute(writer, edit);
    writeImports(writer);
    return guarded(text, writer.changes, writer.source);
  } catch (error) {
    if (error instanceof Refusal) return { refused: error.message };
    console.error(error);
    return { refused: say("edit.notHere") };
  }
}

export { applyChanges };
