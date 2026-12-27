/**
 * What a project holds besides its core (ADR 0025): a piece comes with the first part that needs
 * it. `api`: an application, its admin module, `pnpm bootstrap`. `database`: `packages/db` and
 * Postgres. `engine`: the durable workflows and Valkey. `users`: the people who sign in to the APIs,
 * and their roles (ADR 0069). `github`, `gitlab`: the CI of that host, only when asked for.
 */
export type Piece = "api" | "database" | "engine" | "users" | "github" | "gitlab";

/** What a project gets when nothing is said: not `users`, which a route asks for, nor a CI. */
export const ALL_PIECES: ReadonlySet<Piece> = new Set<Piece>(["api", "database", "engine"]);

/** What each piece cannot do without: the engine writes its runs, and an API runs them. */
const NEEDS: Record<Piece, readonly Piece[]> = {
  // An API alone has no database, no queue and no workflow: its admin API answers `meta` and `app`
  // and the process routes, its health has no probe.
  api: [],
  database: [],
  engine: ["api", "database"],
  users: ["api", "database"],
  github: [],
  gitlab: [],
};

/** The pieces asked for, and those they bring. */
export function withNeeds(pieces: Iterable<Piece>): ReadonlySet<Piece> {
  const all = new Set<Piece>();
  const add = (piece: Piece) => {
    if (all.has(piece)) {
      return;
    }
    all.add(piece);
    NEEDS[piece].forEach(add);
  };
  for (const piece of pieces) {
    add(piece);
  }
  return all;
}

/**
 * The folders and files of the base that come with a piece, or with any of several. Every other
 * path is the core's: a new one at the root of the base is in every project unless listed here.
 */
const PATHS: readonly [path: string, owners: readonly (Piece | `!${Piece}`)[]][] = [
  // What an API holds only with the database or the engine comes first: the first match wins.
  ["apps/api/src/database.ts", ["database"]],
  ["apps/api/src/database.test.ts", ["database"]],
  ["apps/api/src/database-errors.ts", ["database"]],
  ["apps/api/src/database-errors.test.ts", ["engine"]],
  ["apps/api/src/migrate.ts", ["database"]],
  ["apps/api/src/admin/data/data.ts", ["database"]],
  ["apps/api/src/admin/data/data.test.ts", ["engine"]],
  ["apps/api/src/admin/data/data.controller.ts", ["database"]],
  ["apps/api/src/admin/data/duplicates.ts", ["database"]],
  ["apps/api/src/admin/data/duplicates.test.ts", ["engine"]],
  ["apps/api/src/admin/data/postgres-error.ts", ["database"]],
  ["apps/api/src/admin/data/private-columns.test.ts", ["database"]],
  ["apps/api/src/admin/data/people.controller.ts", ["users"]],
  ["apps/api/src/admin/data/people.test.ts", ["users"]],
  ["apps/api/src/admin/data/person-extensions.controller.ts", ["users"]],
  ["apps/api/src/admin/data/person-extensions.test.ts", ["users"]],
  ["apps/api/src/admin/simulation", ["database"]],
  ["apps/api/src/admin/process/lean-admin.ts", ["!engine"]],
  ["apps/api/src/admin/process/lean-admin.test.ts", ["!engine"]],
  ["apps/api/src/telemetry.test.ts", ["engine"]],
  ["apps/api/src/apps/extension-users.ts", ["users"]],
  ["apps/api/src/apps/user.guard.ts", ["users"]],
  ["apps/api/src/apps/user.guard.test.ts", ["users"]],
  ["apps/api/src/apps/user.guard.fixture.ts", ["users"]],
  ["apps/api/src/apps/project-people.test.ts", ["users"]],
  ["apps/api/src/valkey.ts", ["engine"]],
  ["apps/api/src/valkey.test.ts", ["engine"]],
  ["apps/api/src/workflows", ["engine"]],
  ["apps/api/src/admin/actions.controller.ts", ["engine"]],
  ["apps/api/src/admin/actions.test.ts", ["engine"]],
  ["apps/api/src/admin/test-mode/test.controller.ts", ["engine"]],
  ["apps/api/src/admin/test-mode/test-mode.test.ts", ["engine"]],
  ["apps/api/src/admin/admin.test.ts", ["engine"]],
  ["apps/api/src/admin/app-description.test.ts", ["engine"]],
  ["apps/api/development.env", ["database"]],
  [".dockerignore", ["api"]],
  [".github", ["github"]],
  [".gitlab-ci.yml", ["gitlab"]],
  ["apps", ["api"]],
  ["docker", ["database"]],
  ["packages/db/src/roles.ts", ["users"]],
  ["packages/db/src/tables/auth-users.table.ts", ["users"]],
  ["packages/db", ["database"]],
  ["packages/env", ["api", "database"]],
  ["packages/logger", ["api"]],
  ["packages/queue", ["engine"]],
  ["packages/workflow", ["engine"]],
  ["scripts", ["api", "database"]],
  ["tooling/rspack-config", ["api"]],
  ["tooling/vitest-config", ["api", "database"]],
];

/** Whether `pieces` holds the owner `piece`, or lacks it when written `!piece`. */
const ownedBy = (piece: string, pieces: ReadonlySet<Piece>) =>
  piece.startsWith("!") ? !pieces.has(piece.slice(1) as Piece) : pieces.has(piece as Piece);

/** Whether a project with `pieces` has the file `path` of the base. */
export function hasPath(path: string, pieces: ReadonlySet<Piece>) {
  const owned = PATHS.find(([owner]) => path === owner || path.startsWith(`${owner}/`));
  return owned === undefined || owned[1].some((piece) => ownedBy(piece, pieces));
}

/**
 * The share of a piece in a file that several have: `piece:engine` and `end piece:engine`, each in
 * a comment of its own line. `piece:api|database` is for a project with either, `piece:!engine` for
 * one without it. What is written never holds these lines.
 */
const MARKER = /^\s*(?:\/\/|#|<!--)\s*(end )?piece:([a-z|!]+)\s*(?:-->)?\s*$/;

function holds(condition: string, pieces: ReadonlySet<Piece>, where: string) {
  return condition.split("|").some((term) => {
    const name = term.replace(/^!/, "");
    if (!(name in NEEDS)) {
      throw new Error(`${where}: no piece is named ${name}`);
    }
    return pieces.has(name as Piece) !== term.startsWith("!");
  });
}

/** The text of a file of the base for a project with `pieces`, without the markers. */
export function sharesOf(text: string, pieces: ReadonlySet<Piece>, path: string) {
  if (!text.includes("piece:")) {
    return text;
  }
  const kept: string[] = [];
  const open: { condition: string; line: number; drop: boolean }[] = [];
  let removed = false;
  for (const [index, line] of text.split("\n").entries()) {
    const marker = MARKER.exec(line);
    const where = `${path}:${index + 1}`;
    if (marker) {
      const [, end, condition] = marker;
      if (end === undefined) {
        const drop = (open.at(-1)?.drop ?? false) || !holds(condition!, pieces, where);
        open.push({ condition: condition!, line: index + 1, drop });
      } else if (open.pop()?.condition !== condition) {
        throw new Error(`${where}: end piece:${condition} closes another block`);
      }
      removed = true;
      continue;
    }
    if (open.at(-1)?.drop) {
      continue;
    }
    // A block that goes, or its markers, leaves no double blank line.
    const blank = line.trim() === "";
    if (!(removed && blank && (kept.length === 0 || kept.at(-1)!.trim() === ""))) {
      kept.push(line);
    }
    removed = false;
  }
  const unclosed = open.at(-1);
  if (unclosed) {
    throw new Error(`${path}:${unclosed.line}: piece:${unclosed.condition} is never closed`);
  }
  return kept.join("\n");
}

type Json = Record<string, unknown>;

const without = (record: unknown, names: readonly string[]) =>
  Object.fromEntries(Object.entries(record as Json).filter(([name]) => !names.includes(name)));

/** What JSON, which takes no comments, says of a piece the project lacks. */
const JSON_SHARES: Record<string, (content: Json, pieces: ReadonlySet<Piece>) => Json> = {
  "package.json": (root, pieces) => {
    const scripts = root.scripts as Record<string, string>;
    const bootstrap = hasPath("scripts/bootstrap.ts", pieces);
    return {
      ...root,
      scripts: {
        ...without(scripts, [
          ...(bootstrap ? [] : ["bootstrap"]),
          ...(pieces.has("api") ? [] : ["dev"]),
          ...(pieces.has("database") ? [] : ["db:seed", "infra:down", "infra:up"]),
        ]),
        // oxlint fails on a folder that is not there.
        ...(bootstrap ? {} : { lint: scripts.lint!.replace(/ scripts$/, "") }),
      },
    };
  },
  "turbo.json": (turbo, pieces) => ({
    ...(pieces.has("database") ? turbo : without(turbo, ["globalDependencies"])),
    tasks: without(turbo.tasks, pieces.has("api") ? [] : ["openapi", "dev"]),
  }),
  // Beside what it opens (`env.ts`), so that a project the database is added to gets both.
  "apps/api/package.json": (api, pieces) => {
    const scripts = api.scripts as Record<string, string>;
    const dev = scripts.dev!.replace(" --env-file development.env", "");
    return pieces.has("database") ? api : { ...api, scripts: { ...scripts, dev } };
  },
  "packages/db/package.json": (db, pieces) => ({
    ...db,
    dependencies: without(db.dependencies, pieces.has("engine") ? [] : ["@repo/workflow"]),
  }),
};

/** The packages the package.json files of a project take from the catalog. */
function catalogUses(files: readonly { path: string; content: string }[]) {
  return new Set(
    files
      .filter(({ path }) => /(^|\/)package\.json$/.test(path))
      .flatMap(({ content }) =>
        [...content.matchAll(/"([^"]+)":\s*"catalog:/g)].map((match) => match[1]!),
      ),
  );
}

/** pnpm-workspace.yaml without the versions of the packages no package uses. */
function pruneCatalog(yaml: string, used: ReadonlySet<string>) {
  let inCatalog = false;
  return yaml
    .split("\n")
    .filter((line) => {
      if (/^\S/.test(line)) {
        inCatalog = line === "catalog:";
        return true;
      }
      const name = inCatalog ? /^ {2}"?([^":\s][^":]*)"?:/.exec(line)?.[1] : undefined;
      return name === undefined || used.has(name);
    })
    .join("\n");
}

/** The files of the base as a project with `pieces` has them. */
export function filesWith<File extends { path: string; content: string }>(
  files: readonly File[],
  pieces: ReadonlySet<Piece>,
): File[] {
  const mine = files.map((file) => {
    const whole = [...ALL_PIECES].every((piece) => pieces.has(piece));
    const share = whole ? undefined : JSON_SHARES[file.path];
    const content = share
      ? `${JSON.stringify(share(JSON.parse(file.content) as Json, pieces), null, 2)}\n`
      : sharesOf(file.content, pieces, file.path);
    return { ...file, content };
  });
  const used = catalogUses(mine);
  return mine.map((file) =>
    file.path === "pnpm-workspace.yaml"
      ? { ...file, content: pruneCatalog(file.content, used) }
      : file,
  );
}
