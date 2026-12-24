import type { SyntaxNode } from "@lezer/common";

import { declareEvent } from "./create-elements";
import { ownController, type WrittenFile } from "./create-workflow";
import { afterDeletion, deletedFile, removeMember } from "./delete-file";
import { applyChanges } from "./edit";
import { dropUnusedImports, syncImports } from "./edit-imports";
import { addToModule, aliasOf, edited, listOf, moduleIn } from "./edit-module";
import { quoted, Refusal, Writer } from "./edit-writer";
import { relativeTo } from "./move-imports";
import { resolveImport } from "./places";
import { classes, decoratorSettings, importsOf } from "./read-file";
import { argumentsOf, children, findAll, readsName, type Source, sourceOf } from "./syntax";
import { calleeOf } from "./workflow";

// What a module lists of the files of a folder follows them when they get a module of their own
// (« En faire un module », R20 of the feedback of 2026-12-21): the workflows, functions and
// controllers it provides, the events it declares to the engine, the modules it imports, and the
// routes its controllers serve for those workflows. They go to the new module, which gets a
// controller of its own for the routes when it has none.

/** What a module lists, by the name it is listed under and the file that name comes from. */
export interface Listed {
  name: string;
  /** With its extension: `apps/api/src/test/test.workflow.ts`. */
  file: string;
}

/** What a module lists of the files an `owns` accepts. */
export interface Registered {
  modules: Listed[];
  providers: Listed[];
  controllers: Listed[];
  events: Listed[];
}

const NEST = "@nestjs/common";
const SWAGGER = "@nestjs/swagger";
const WORKFLOWS = "#src/workflows/workflows.module";
/** The field the constructor of a controller gives `Workflows` in, as the creation of a route writes it. */
const WORKFLOWS_FIELD = "workflows";

/** The file a name is imported from in `path`, by the project's conventions; none for a package. */
function fileOf(path: string, imports: Readonly<Record<string, string>>, name: string) {
  const from = imports[name];
  const file = from === undefined ? undefined : resolveImport(path, from);
  return file === undefined ? undefined : `${file}.ts`;
}

/** The events a module declares to the engine: `WorkflowsModule.forFeature({ events: [a, b] })`. */
function declaredEvents(writer: Writer, read: ReturnType<typeof moduleIn>) {
  const list = read.settings.get("imports");
  if (list?.name !== "ArrayExpression") return [];
  return children(list).flatMap((item) => {
    if (item.name !== "CallExpression") return [];
    if (writer.source.path(calleeOf(item))?.join(".") !== "WorkflowsModule.forFeature") return [];
    const [options] = argumentsOf(item);
    const events =
      options?.name === "ObjectExpression"
        ? writer.source.properties(options).get("events")
        : undefined;
    return events?.name === "ArrayExpression"
      ? children(events).flatMap((event) =>
          event.name === "VariableName" ? [writer.source.of(event)] : [],
        )
      : [];
  });
}

/**
 * What `module` lists that comes from a file `owns` accepts. A module whose lists are not written
 * as lists of names (a spread, a call) lists nothing here: it is left as it is.
 */
export function registeredIn(
  module: { path: string; text: string },
  owns: (file: string) => boolean,
): Registered {
  try {
    const writer = new Writer(module.path, module.text);
    const read = moduleIn(writer);
    const imports = importsOf(writer.source);
    const listed = (names: string[]) =>
      names.flatMap((name) => {
        const file = fileOf(module.path, imports, name);
        return file !== undefined && owns(file) ? [{ name, file }] : [];
      });
    const importsList = read.settings.get("imports");
    const modules =
      importsList?.name === "ArrayExpression"
        ? children(importsList).flatMap((item) =>
            item.name === "VariableName" ? [writer.source.of(item)] : [],
          )
        : [];
    return {
      modules: listed(modules),
      providers: listed(listOf(writer, read.settings.get("providers"), "providers")),
      controllers: listed(listOf(writer, read.settings.get("controllers"), "controllers")),
      events: listed(declaredEvents(writer, read)),
    };
  } catch (error) {
    if (error instanceof Refusal)
      return { modules: [], providers: [], controllers: [], events: [] };
    throw error;
  }
}

/** The files of the controllers `module` lists: to read before their routes can move. */
export function controllerFilesOf(module: { path: string; text: string }) {
  return registeredIn(module, () => true).controllers.map(({ file }) => file);
}

/**
 * The routes of a controller that read a name of the files moved (`this.workflows.run(Name, …)`)
 * and use nothing of the controller but its `workflows`: another would be cut from what it uses,
 * and stays.
 */
function routesOf(path: string, source: Source, owns: (file: string) => boolean) {
  const imports = importsOf(source);
  const moved = new Set(
    Object.keys(imports).filter((name) => {
      const file = fileOf(path, imports, name);
      return file !== undefined && owns(file);
    }),
  );
  if (moved.size === 0) return [];
  const found: SyntaxNode[] = [];
  for (const declared of classes(source)) {
    if (!declared.body || !decoratorSettings(declared.decorators, "Controller", source)) continue;
    for (const member of declared.body.getChildren("MethodDeclaration")) {
      const name = member.getChild("PropertyDefinition");
      if (name && source.of(name) === "constructor") continue;
      const reads = findAll(member, readsName).some((node) => moved.has(source.of(node)));
      const text = source.text.slice(member.from, member.to);
      // Deliberately conservative: read on the raw text, a `this.x` in a comment or a string, or
      // `workflows` under another field name, keeps the route where it is (the safe side).
      const uses = [...text.matchAll(/\bthis\.(\w+)/g)].map((match) => match[1]);
      if (reads && uses.every((use) => use === WORKFLOWS_FIELD)) found.push(member);
    }
  }
  return found;
}

/** The module a name is imported from, said from the file that takes it in. */
function moduleFor(from: string, to: string, specifier: string) {
  if (!specifier.startsWith(".")) return specifier;
  const file = resolveImport(from, specifier);
  if (file === undefined) return specifier;
  return aliasOf(`${file}.ts`) ?? relativeTo(to.slice(0, to.lastIndexOf("/")), file);
}

/** A controller made for routes taken from others: its constructor, and the routes after it. */
function newController(className: string, modulePath: string) {
  const tag = /^apps\/[^/]+\/src\/(.+)\/[^/]+$/.exec(modulePath)?.[1];
  return [
    `import { Controller, Inject } from ${quoted(NEST)};`,
    ...(tag === undefined ? [] : [`import { ApiTags } from ${quoted(SWAGGER)};`]),
    "",
    `import { Workflows } from ${quoted(WORKFLOWS)};`,
    "",
    ...(tag === undefined ? [] : [`@ApiTags(${quoted(tag)})`]),
    "@Controller()",
    `export class ${className} {`,
    "  constructor(@Inject(Workflows) private readonly workflows: Workflows) {}",
    "}",
    "",
  ].join("\n");
}

/** The body of the class `className` in `text`, and the constructor it has, if any. */
function classIn(writer: Writer, className: string) {
  const body = classes(writer.source).find((declared) => declared.name === className)?.body;
  const constructor = body?.getChildren("MethodDeclaration").find((member) => {
    const name = member.getChild("PropertyDefinition");
    return name !== null && writer.source.of(name) === "constructor";
  });
  return { body, constructor };
}

/**
 * `routes` at the end of the class `className` of a controller: undefined when it cannot take
 * them, which run `this.workflows`: it has a constructor that does not give it `Workflows` there.
 */
function withRoutes(path: string, text: string, className: string, routes: readonly string[]) {
  const writer = new Writer(path, text);
  const { body, constructor } = classIn(writer, className);
  if (!body) return undefined;
  if (constructor) {
    const given = new RegExp(`private\\s+readonly\\s+${WORKFLOWS_FIELD}\\s*:\\s*Workflows\\b`);
    if (!given.test(text.slice(constructor.from, constructor.to))) return undefined;
  }
  const close = body.lastChild!;
  const at = text.slice(0, close.from).trimEnd().length;
  const made = `  constructor(@Inject(Workflows) private readonly ${WORKFLOWS_FIELD}: Workflows) {}`;
  const empty = body.getChildren("MethodDeclaration").length === 0;
  const lines = empty ? [made] : [];
  writer.change(at, close.from, `${empty ? "\n" : "\n\n"}${[...lines, ...routes].join("\n\n")}\n`);
  return { text: applyChanges(text, writer.changes), constructed: lines.length > 0 };
}

/** What taking the registrations of a folder writes: the two modules, and the controllers. */
export interface Taken {
  /** The module that listed them, without them. */
  from: string;
  /** The module that lists them now. */
  to: string;
  /** The controllers written: those that lost routes, the one that got them. */
  controllers: WrittenFile[];
}

/**
 * What `from` lists of the files `owns` accepts goes to the module `to`, and the routes of the
 * `controllers` that `from` lists, as far as they run those files, go to a controller of `to`:
 * the one of the folder that `from` listed, or one made. `controllers` are the files `from`
 * lists, read.
 */
export function takeRegistrations(
  from: { path: string; text: string },
  to: { path: string; text: string; className: string },
  owns: (file: string) => boolean,
  controllers: readonly { path: string; text: string }[],
): Taken {
  const found = registeredIn(from, owns);
  const files = [...found.modules, ...found.providers, ...found.controllers, ...found.events];
  let fromText = from.text;
  for (const file of new Set(files.map((one) => one.file))) {
    fromText = afterDeletion(from.path, fromText, deletedFile(file, undefined)).text;
  }

  let toText = to.text;
  const list = (key: "imports" | "providers" | "controllers", name: string, alias: string) => {
    [toText] = edited(to.path, toText, (writer) => syncImports(writer, [], [name], alias));
    [toText] = edited(to.path, toText, (writer) =>
      addToModule(writer, moduleIn(writer), key, name),
    );
  };
  for (const one of found.modules) list("imports", one.name, aliasOf(one.file)!);
  for (const one of found.providers) list("providers", one.name, aliasOf(one.file)!);
  for (const one of found.controllers) list("controllers", one.name, aliasOf(one.file)!);
  for (const one of found.events) {
    [toText] = edited(to.path, toText, (writer) =>
      syncImports(writer, [], [one.name], aliasOf(one.file)!),
    );
    let engine: boolean;
    [toText, engine] = edited(to.path, toText, (writer) => declareEvent(writer, one.name));
    if (engine) {
      [toText] = edited(to.path, toText, (writer) =>
        syncImports(writer, [], ["WorkflowsModule"], WORKFLOWS),
      );
    }
  }

  // The routes of the controllers of other folders that run the workflows moved.
  const owned = found.controllers.map((one) => one.file);
  const written: WrittenFile[] = [];
  const routes: string[] = [];
  const names = new Map<string, string>();
  for (const controller of controllers) {
    if (owns(controller.path)) continue;
    const source = sourceOf(controller.text);
    const taking = routesOf(controller.path, source, owns);
    if (taking.length === 0) continue;
    const imports = importsOf(source);
    const writer = new Writer(controller.path, controller.text);
    for (const route of taking) {
      // The first line starts at its decorator, the others keep their indentation.
      routes.push(`  ${controller.text.slice(route.from, route.to)}`);
      for (const node of findAll(route, (found) => readsName(found) || found.name === "TypeName")) {
        // `z.output<…>` names `z`.
        const name = source.of(node).split(".")[0]!;
        const specifier = imports[name];
        if (specifier !== undefined)
          names.set(name, moduleFor(controller.path, to.path, specifier));
      }
      removeMember(writer, route);
    }
    dropUnusedImports(
      writer,
      taking.map((route) => ({ from: route.from, to: route.to })),
    );
    written.push({
      path: controller.path,
      text: applyChanges(controller.text, writer.changes),
      added: false,
    });
  }
  if (routes.length === 0) return { from: fromText, to: toText, controllers: [] };

  const own = controllers.find((controller) => owned.includes(controller.path));
  const ownName = found.controllers.find((one) => one.file === own?.path)?.name;
  const place =
    own && ownName ? { path: own.path, className: ownName } : ownController(to.path, to.className);
  const base = own?.text ?? newController(place.className, to.path);
  const made = withRoutes(place.path, base, place.className, routes);
  // A controller of the folder that cannot take them leaves them where they are.
  if (!made) return { from: fromText, to: toText, controllers: [] };
  let text = made.text;
  const here = importsOf(sourceOf(text));
  for (const [name, module] of names) {
    if (here[name] === module) continue;
    [text] = edited(place.path, text, (writer) => syncImports(writer, [], [name], module));
  }
  if (!own) {
    list("controllers", place.className, aliasOf(place.path)!);
  }
  return {
    from: fromText,
    to: toText,
    controllers: [...written, { path: place.path, text, added: !own }],
  };
}

/**
 * A file moved from a folder of one module to a folder of another (R20, the case beside « En faire
 * un module »): what `from`, the module that lists it, lists of it goes to `to`, the module nearest
 * its new folder, with the routes other controllers serve for it. The texts are read once the
 * imports that name the file at its new path are written: `file` is that new path. Nothing when
 * `from` lists nothing of it, or a module cannot be read as a module.
 */
export function reregisterMovedFile(
  file: string,
  from: { path: string; text: string },
  to: { path: string; text: string },
  controllers: readonly { path: string; text: string }[],
): { files: WrittenFile[] } | undefined {
  const owns = (path: string) => path === file;
  const found = registeredIn(from, owns);
  if (
    found.modules.length +
      found.providers.length +
      found.controllers.length +
      found.events.length ===
    0
  ) {
    return undefined;
  }
  let className: string | undefined;
  try {
    className = moduleIn(new Writer(to.path, to.text)).className;
  } catch (error) {
    if (error instanceof Refusal) return undefined;
    throw error;
  }
  if (className === undefined) return undefined;
  try {
    const taken = takeRegistrations(from, { ...to, className }, owns, controllers);
    return {
      files: [
        { path: from.path, text: taken.from, added: false },
        { path: to.path, text: taken.to, added: false },
        ...taken.controllers,
      ],
    };
  } catch (error) {
    if (error instanceof Refusal) return undefined;
    throw error;
  }
}
