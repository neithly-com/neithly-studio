import type { SyntaxNode } from "@lezer/common";

import { indentOf, refuse, type Writer } from "./edit-writer";
import {
  checkColumns,
  checkOrder,
  keyOf,
  projectionOf,
  type RouteColumn,
  writableOf,
} from "./route-table";
import { say } from "./say";
import { children } from "./syntax";

/**
 * A block of a route, written in its method as a developer would (the organigram of a route): a
 * query of the database, or the launch of a workflow. Each is one statement of the method.
 */
export type RouteBlock =
  | {
      does: "list" | "read" | "insert" | "upsert" | "update" | "delete" | "count" | "sum";
      table: string;
      /** The column a total adds up. */
      column?: string | undefined;
      /** The column a list is in the order of. */
      orderBy?: string | undefined;
      /** The columns of `table`: a block reads none that is secret and writes only what may be. */
      columns?: RouteColumn[] | undefined;
    }
  | { does: "launch"; workflow: string; from?: string | undefined }
  /** A call of an address, with `fetch`: the response is kept, the route answers what it says. */
  | { does: "http"; method: string; url: string }
  /** A statement of the developer's own: it keeps a result the code after it may use. */
  | { does: "code" };

/** Where a block goes in a route: after the statement that holds a part, first, or last. */
export type BlockPlace = { after: number } | "first" | "last";

const quoted = (text: string) => JSON.stringify(text);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** What the parameters of a route give a block to work with: `@Param("id") id`, `@Body() body`. */
function givenBy(writer: Writer, member: SyntaxNode) {
  const list = member.getChild("ParamList");
  const text = list ? writer.source.of(list) : "";
  return {
    id: /@Param\(\s*["']id["']\s*\)\s*id\b/.test(text),
    body: /@Body\(\s*\)\s*body\b/.test(text),
  };
}

/** What a request may write, field by field: no other column is ever taken from the body. */
function picked(columns: readonly RouteColumn[]) {
  const fields = writableOf(columns);
  if (fields.length === 0) refuse(say("controller.noFields"));
  return `{ ${fields.map(({ name }) => `${name}: body.${name}`).join(", ")} }`;
}

/** The imports a block needs: `[name, module]`. */
export type Needs = [string, string][];

/** The code of a block, without its name or its `return`; what it needs imported. */
function expressionOf(
  writer: Writer,
  member: SyntaxNode,
  classBody: SyntaxNode,
  block: RouteBlock,
): { code: string; needs: Needs; keeps: "row" | "rows" | "value" | "nothing" } {
  if (block.does === "launch") {
    if (!IDENTIFIER.test(block.workflow)) {
      refuse(say("controller.notIdentifier", { name: block.workflow }));
    }
    if (!/\bworkflows\s*:/.test(writer.source.of(classBody))) refuse(say("controller.noWorkflows"));
    return {
      code: `this.workflows.run(${block.workflow}, {})`,
      needs: block.from ? [[block.workflow, block.from]] : [],
      keeps: "nothing",
    };
  }
  if (block.does === "http") {
    if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(block.method))
      refuse(say("controller.notIdentifier", { name: block.method }));
    return {
      code: `fetch(${quoted(block.url)}, { method: ${quoted(block.method)} })`,
      needs: [],
      keeps: "value",
    };
  }
  if (block.does === "code") return { code: "null", needs: [], keeps: "value" };
  const { table, orderBy } = block;
  for (const name of [table, orderBy ?? "x"]) {
    if (!IDENTIFIER.test(name)) refuse(say("controller.notIdentifier", { name }));
  }
  if (block.columns === undefined) refuse(say("controller.noColumns"));
  checkColumns(block.columns);
  checkOrder(block.columns, orderBy);
  const columns = block.columns;
  const given = givenBy(writer, member);
  const needs: Needs = [[table, "@repo/db"]];
  const where = `.where(eq(${table}.${keyOf(columns)}, id))`;
  const byId = () => {
    if (!given.id) refuse(say("controller.needs", { what: '@Param("id") id' }));
    needs.push(["eq", "drizzle-orm"]);
  };
  const from = `this.db.select(${projectionOf(table, columns)}).from(${table})`;
  switch (block.does) {
    case "list":
      return {
        code: `${from}${orderBy === undefined ? "" : `.orderBy(${table}.${orderBy})`}`,
        needs,
        keeps: "rows",
      };
    case "read":
      if (given.id) needs.push(["eq", "drizzle-orm"]);
      return { code: `${from}${given.id ? where : ""}.limit(1)`, needs, keeps: "row" };
    case "insert":
      if (!given.body) refuse(say("controller.needs", { what: "@Body() body" }));
      return {
        code: `this.db.insert(${table}).values(${picked(columns)})`,
        needs,
        keeps: "nothing",
      };
    case "upsert":
      // The key is the one of the address: the row with it is updated, else added. A request does
      // not choose a key, so a route without `:id` could never conflict.
      byId();
      if (!given.body) refuse(say("controller.needs", { what: "@Body() body" }));
      return {
        code: `this.db.insert(${table}).values({ ${keyOf(columns)}: id, ...${picked(columns)} }).onConflictDoUpdate({ target: ${table}.${keyOf(columns)}, set: ${picked(columns)} })`,
        needs,
        keeps: "nothing",
      };
    case "count":
      needs.push(["count", "drizzle-orm"]);
      return {
        code: `this.db.select({ count: count() }).from(${table})`,
        needs,
        keeps: "row",
      };
    case "sum": {
      const column = block.column ?? "";
      if (!IDENTIFIER.test(column)) refuse(say("controller.notIdentifier", { name: column }));
      const found = columns.find((each) => each.name === column);
      if (!found || found.secret) refuse(say("controller.noColumns"));
      needs.push(["sum", "drizzle-orm"]);
      return {
        code: `this.db.select({ total: sum(${table}.${column}).mapWith(Number) }).from(${table})`,
        needs,
        keeps: "row",
      };
    }
    case "update":
      byId();
      if (!given.body) refuse(say("controller.needs", { what: "@Body() body" }));
      return {
        code: `this.db.update(${table}).set(${picked(columns)})${where}`,
        needs,
        keeps: "nothing",
      };
    case "delete":
      byId();
      return { code: `this.db.delete(${table})${where}`, needs, keeps: "nothing" };
  }
}

/** A name no statement of the method nor its parameters uses: `rows`, then `rows2`. */
function freeName(writer: Writer, member: SyntaxNode, base: string, besides: string[] = []) {
  const text = writer.source.of(member);
  let name = base;
  for (let count = 2; new RegExp(`\\b${name}\\b`).test(text) || besides.includes(name); count++) {
    name = `${base}${count}`;
  }
  return name;
}

/** The statement written for a block, the name it keeps what it gives under (`const rows =`). */
function statementOf(
  writer: Writer,
  member: SyntaxNode,
  classBody: SyntaxNode,
  block: RouteBlock,
  name?: string,
) {
  const { code, needs, keeps } = expressionOf(writer, member, classBody, block);
  if (keeps === "nothing") return { text: `await ${code};`, needs };
  if (keeps === "value") {
    // What a call or a statement of the developer gives is kept for the code after it, and the
    // route does not answer it as it is (a `Response`, nothing yet): only the queries are.
    const base = block.does === "http" ? "response" : "result";
    const named = name ?? freeName(writer, member, base);
    const note = block.does === "code" ? " // Write the code of this block here." : "";
    return {
      text: `const ${named} = ${block.does === "http" ? "await " : ""}${code};${note}`,
      needs,
    };
  }
  const kept = name ?? freeName(writer, member, keeps);
  return keeps === "rows"
    ? { text: `const ${kept} = await ${code};`, needs, kept }
    : { text: `const [${kept}] = await ${code};`, needs, kept };
}

/** The block of statements of a route's method: refused when it has none. */
const bodyOf = (member: SyntaxNode) => member.getChild("Block") ?? refuse(say("controller.gone"));

/** The statement of the method's body that holds the offset: a block nests no part here. */
function topLevelAt(writer: Writer, block: SyntaxNode, offset: number) {
  const found = children(block).find(
    (statement) => statement.from <= offset && offset < statement.to,
  );
  return found ?? refuse(say("controller.blockGone"));
}

/** Writes a new block at its place; what it needs imported is given back. */
export function addBlock(
  writer: Writer,
  member: SyntaxNode,
  classBody: SyntaxNode,
  place: BlockPlace,
  block: RouteBlock,
): Needs {
  const body = bodyOf(member);
  const { text, needs, kept } = statementOf(writer, member, classBody, block);
  const indent = `${indentOf(writer.lineAt(member.from).text)}${writer.unit}`;
  const statements = children(body);
  const last = statements.at(-1);
  // A route that answers nothing yet (`return [];`) answers with what the block reads.
  if (
    kept !== undefined &&
    last?.name === "ReturnStatement" &&
    /^return\s*(\[\s*\]|\{\s*\}|null|undefined)?\s*;?$/.test(writer.source.of(last))
  ) {
    writer.change(last.from, last.to, `return ${kept};`);
  }
  if (place === "first" || (statements.length === 0 && place === "last")) {
    const open = body.firstChild as SyntaxNode;
    writer.change(open.to, open.to, `\n${indent}${text}`);
  } else if (place === "last") {
    if (last && (last.name === "ReturnStatement" || last.name === "ThrowStatement")) {
      const line = writer.lineAt(last.from);
      writer.change(line.from, line.from, `${indent}${text}\n`);
    } else if (last) {
      writer.change(last.to, last.to, `\n${indent}${text}`);
    }
  } else {
    const statement = topLevelAt(writer, body, place.after);
    if (statement.name === "ReturnStatement" || statement.name === "ThrowStatement") {
      refuse(say("part.afterEnd"));
    }
    writer.change(statement.to, statement.to, `\n${indent}${text}`);
  }
  return needs;
}

/** Replaces the block at `at` by another, keeping the name it keeps its result under. */
export function setBlock(
  writer: Writer,
  member: SyntaxNode,
  classBody: SyntaxNode,
  at: number,
  block: RouteBlock,
): Needs {
  const statement = topLevelAt(writer, bodyOf(member), at);
  const old = writer.source.of(statement);
  const kept = /^const\s+(?:\[\s*)?([A-Za-z_$][\w$]*)/.exec(old)?.[1];
  const returned = statement.name === "ReturnStatement";
  const { text, needs, kept: keptNow } = statementOf(writer, member, classBody, block, kept);
  // What the rest of the method reads under that name must still be what it was.
  const shape = (code: string) => (/^const\s+\[/.test(code) ? "row" : "rows");
  if (kept !== undefined && !returned) {
    const used = new RegExp(`\\b${kept}\\b`, "g");
    const reads = (writer.source.of(member).match(used) ?? []).length > 1;
    if (reads && (keptNow === undefined || shape(text) !== shape(old))) {
      refuse(say("controller.blockKept", { name: kept }));
    }
  }
  if (returned) {
    // `return this.db…;` keeps no name: only the query itself is the answer.
    const { code } = expressionOf(writer, member, classBody, block);
    writer.change(statement.from, statement.to, `return ${code};`);
  } else {
    writer.change(statement.from, statement.to, text);
  }
  return needs;
}

/** Takes the block at `at` off, with its line. */
export function removeBlock(writer: Writer, member: SyntaxNode, at: number) {
  const statement = topLevelAt(writer, bodyOf(member), at);
  const line = writer.lineAt(statement.from);
  const end = writer.lineAt(statement.to);
  writer.change(line.from, Math.min(writer.text.length, end.to + 1), "");
}
