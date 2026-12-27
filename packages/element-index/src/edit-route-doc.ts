import type { SyntaxNode } from "@lezer/common";

import { indentOf, refuse, type Writer } from "./edit-writer";
import { STATUS_OF } from "./route-doc";
import { say } from "./say";
import { argumentsOf } from "./syntax";

/** What the editor writes in the OpenAPI decorators of a route, besides its summary. */
export type RouteDocItem =
  | { input: { name: string; in: "query" | "path" }; description?: string | undefined }
  | { response: number; description?: string | undefined };

const quoted = (text: string) => JSON.stringify(text);

/** The decorator of the method that documents `item`, with its options object. */
function find(writer: Writer, member: SyntaxNode, item: RouteDocItem) {
  for (const decorator of member.getChildren("Decorator")) {
    const call = decorator.getChild("CallExpression");
    const callee = call?.firstChild;
    if (!call || callee?.name !== "VariableName") continue;
    const name = writer.source.of(callee);
    const object = argumentsOf(call)[0];
    const options = writer.source.properties(object);
    const same =
      "input" in item
        ? name === (item.input.in === "query" ? "ApiQuery" : "ApiParam") &&
          writer.source.string(options.get("name")) === item.input.name
        : (name === "ApiResponse" &&
            writer.source.literal(options.get("status")) === item.response) ||
          STATUS_OF[name] === item.response;
    if (same) return { decorator, object, options };
  }
  return undefined;
}

/** The decorator written for an item that has none: its name, its code, what it imports. */
function newDecorator(item: RouteDocItem) {
  const description =
    item.description === undefined || item.description === ""
      ? []
      : [`description: ${quoted(item.description)}`];
  if ("input" in item) {
    const decorator = item.input.in === "query" ? "ApiQuery" : "ApiParam";
    // A query the code reads is optional until it says otherwise.
    const required = item.input.in === "query" ? ["required: false"] : [];
    return {
      decorator,
      code: `@${decorator}({ ${[`name: ${quoted(item.input.name)}`, ...required, ...description].join(", ")} })`,
    };
  }
  return {
    decorator: "ApiResponse",
    code: `@ApiResponse({ ${[`status: ${item.response}`, ...description].join(", ")} })`,
  };
}

/** Writes, changes or takes off (`remove`) the documentation of one input or one response. */
export function writeDocItem(
  writer: Writer,
  member: SyntaxNode,
  item: RouteDocItem,
  remove: boolean,
): [string, string][] {
  const found = find(writer, member, item);
  if (!found) {
    if (remove) return [];
    const first = member.getChildren("Decorator")[0] ?? member;
    const indent = indentOf(writer.lineAt(first.from).text);
    const { decorator, code } = newDecorator(item);
    // After the others, before the method: the order the code reads in.
    const last = member.getChildren("Decorator").at(-1);
    if (last) {
      const line = writer.lineAt(last.to);
      writer.change(line.to, line.to, `\n${indent}${code}`);
    } else {
      writer.change(first.from, first.from, `${code}\n${indent}`);
    }
    return [[decorator, "@nestjs/swagger"]];
  }
  const { decorator, object, options } = found;
  if (remove) {
    const line = writer.lineAt(decorator.from);
    writer.change(line.from, Math.min(writer.text.length, line.to + 1), "");
    return [];
  }
  if (object?.name !== "ObjectExpression") refuse(say("controller.docInCode"));
  const description = item.description ?? "";
  const keys = [...options.keys()];
  const properties = object.getChildren("Property");
  const place = keys.indexOf("description");
  if (place >= 0) {
    const value = options.get("description");
    if (!value || writer.source.string(value) === undefined) refuse(say("controller.docInCode"));
    if (description === "") {
      const own = properties[place] as SyntaxNode;
      const next = properties[place + 1];
      const before = properties[place - 1];
      if (next) writer.change(own.from, next.from, "");
      else if (before) writer.change(before.to, own.to, "");
      else writer.change(own.from, own.to, "");
    } else {
      writer.change(value.from, value.to, quoted(description));
    }
  } else if (description !== "") {
    const last = properties.at(-1);
    if (last) writer.change(last.to, last.to, `, description: ${quoted(description)}`);
    else refuse(say("controller.docInCode"));
  }
  return [];
}
