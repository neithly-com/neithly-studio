import { said } from "./say";
import type { Problem } from "./types";

// What the project says about roles against the rules of the Permissions extension (ADR 0092): the
// rules are `data/permissions.json`; a route asks for a role by its name, and so does `ROLES`.

/** Where an installed Permissions keeps its rules: the folder of the extension, by its key (ADR 0051). */
export const PERMISSIONS_PATH = "packages/neithly-com--permissions/data/permissions.json";
/** And Scope its own: its presence says that the rules are narrowed. */
export const SCOPE_PATH = "packages/neithly-com--scope/data/scope.json";

export interface RoleAsked {
  /** The controller file, and the route as the page of the console names it. */
  path: string;
  route: string;
  roles: readonly string[];
}

/**
 * What is wrong between the rules file and the code: a file that cannot be read (the application
 * would not start), a route asking for a role the file does not have (nobody passes it, so it
 * closes, but it was surely meant), a route asking for the default role (which people with none now
 * have, where they had nothing before), and a role of `ROLES` the file left out. Nothing is said
 * when the project has no rules file.
 */
export function permissionsProblems(input: {
  file: string | undefined;
  asked: readonly RoleAsked[];
  codeRoles?: readonly string[];
  /** Scope is installed in the project (its folder holds its data). */
  scopeInstalled?: boolean;
}): Problem[] {
  if (input.file === undefined) return [];
  const problem = (
    severity: Problem["severity"],
    code: string,
    path: string,
    words: ReturnType<typeof said>,
  ): Problem => ({ severity, code, ...words, path });

  let roles: { id: string; name: string }[];
  let defaultRole: string | undefined;
  let scoped = false;
  let rules: Record<string, Record<string, unknown>> = {};
  try {
    const parsed = JSON.parse(input.file) as {
      roles?: unknown;
      defaultRole?: unknown;
      rules?: unknown;
      scoped?: unknown;
    };
    scoped = parsed.scoped === true;
    rules = parsed.rules && typeof parsed.rules === "object" ? (parsed.rules as typeof rules) : {};
    if (!Array.isArray(parsed.roles)) throw new Error("roles must be a list");
    roles = parsed.roles.map((role: { id?: unknown; name?: unknown }) => {
      if (typeof role?.id !== "string" || typeof role.name !== "string") {
        throw new Error("each role needs an id and a name");
      }
      return { id: role.id, name: role.name };
    });
    defaultRole = typeof parsed.defaultRole === "string" ? parsed.defaultRole : undefined;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return [
      problem(
        "error",
        "permissions-file",
        PERMISSIONS_PATH,
        said("permissions.invalidFile", { reason }),
      ),
    ];
  }

  const names = new Set(roles.map((role) => role.name));
  const standard = roles.find((role) => role.id === defaultRole)?.name;
  const found: Problem[] = [];
  if (input.scopeInstalled === true && !scoped) {
    found.push(
      problem("error", "scope-unmarked", PERMISSIONS_PATH, said("permissions.scopeUnmarked", {})),
    );
  } else if (input.scopeInstalled === false && scoped) {
    found.push(problem("error", "scope-gone", PERMISSIONS_PATH, said("permissions.scopeGone", {})));
  }
  for (const { path, route, roles: wanted } of input.asked) {
    for (const role of wanted) {
      if (!names.has(role)) {
        found.push(
          problem("error", "unknown-role", path, said("permissions.unknownRole", { route, role })),
        );
      } else if (role === standard) {
        found.push(
          problem(
            "warning",
            "default-role-asked",
            path,
            said("permissions.defaultRole", { route, role }),
          ),
        );
      }
    }
  }
  const ids = new Set(roles.map((role) => role.id));
  for (const [table, byRole] of Object.entries(rules)) {
    for (const role of Object.keys(byRole ?? {})) {
      if (!ids.has(role)) {
        found.push(
          problem(
            "warning",
            "unknown-rule-role",
            PERMISSIONS_PATH,
            said("permissions.unknownRuleRole", { role, table }),
          ),
        );
      }
    }
  }
  for (const role of input.codeRoles ?? []) {
    if (!names.has(role)) {
      found.push(
        problem(
          "warning",
          "code-role-missing",
          PERMISSIONS_PATH,
          said("permissions.codeRoleMissing", { role }),
        ),
      );
    }
  }
  return found;
}
