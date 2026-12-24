import { InvalidRequest, repoPath } from "#src/names";
import { packageName, packageVersion } from "#src/packages/package-rules";

/** What a change of the packages of a project asks (ADR 0089), checked before any command runs. */
export type PackagesInput = {
  branch: string;
  action: "add" | "update" | "remove";
  name: string;
  version?: string | undefined;
  /**
   * Where the package goes: an application or a shared package of the monorepo, or `.` for its
   * root.
   */
  target: string;
  /** In `devDependencies`, as the root's tools are. */
  dev?: boolean | undefined;
  /** The packages whose install script an admin allows: all others with a script stay blocked. */
  allowScripts?: string[] | undefined;
};

/** A change as the commands see it: every field checked, none of it reaching a shell. */
export type PackagesChange = {
  action: PackagesInput["action"];
  name: string;
  version: string;
  target: string;
  dev: boolean;
  allowScripts: string[];
};

export function packagesChange(input: PackagesInput): PackagesChange {
  const target = input.target === "." ? "." : repoPath(input.target);
  if (target !== "." && !/^(apps|packages)\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(target)) {
    throw new InvalidRequest("A package goes in an application, a shared package or the root");
  }
  return {
    action: input.action,
    name: packageName(input.name),
    version: packageVersion(input.version),
    target,
    dev: input.dev ?? false,
    allowScripts: (input.allowScripts ?? []).map(packageName),
  };
}

/**
 * The arguments of the pnpm command that changes the manifests and the lockfile and installs
 * nothing: no script of any package runs. The registry is given on the command line, which wins
 * over the `.npmrc` of the repository.
 */
export function pnpmArguments(change: PackagesChange, registry: string) {
  const where = change.target === "." ? ["--workspace-root"] : ["--filter", `./${change.target}`];
  // A `.pnpmfile.cjs` of the branch is code: it does not run here.
  const common = [
    "--lockfile-only",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    "--registry",
    registry,
  ];
  if (change.action === "remove") return ["remove", change.name, ...where, ...common];
  return [
    "add",
    `${change.name}@${change.version}`,
    // The version that was checked is the version written, never a range that moves.
    "--save-exact",
    ...(change.dev ? ["--save-dev"] : []),
    ...where,
    ...common,
  ];
}

/** The manifest a change writes, beside the lockfile and the decisions on scripts. */
export function manifestOf(change: PackagesChange) {
  return change.target === "." ? "package.json" : `${change.target}/package.json`;
}

/** What a commit of a change may hold: nothing else of the branch. */
export function packagePaths(change: PackagesChange) {
  return [manifestOf(change), "pnpm-lock.yaml", "pnpm-workspace.yaml"];
}

/** The packages a lockfile holds, once each, by name and version: its `packages:` section. */
export function lockedPackages(lockfile: string) {
  const found = new Map<string, { name: string; version: string }>();
  let inPackages = false;
  for (const line of lockfile.split("\n")) {
    if (/^\S/.test(line)) inPackages = line.startsWith("packages:");
    if (!inPackages) continue;
    const match = /^ {2}'?((?:@[^/@\s']+\/)?[^@\s']+)@(\d[^:(\s']*)(?:\([^:]*)?'?:\s*$/.exec(line);
    if (match?.[1] && match[2]) {
      found.set(`${match[1]}@${match[2]}`, { name: match[1], version: match[2] });
    }
  }
  return [...found.values()];
}

/**
 * The packages `pnpm-workspace.yaml` already decides on, whichever the decision: the `permissions`
 * block (a mapping per package) and `allowBuilds`, which pnpm writes in a file that has no
 * `permissions` block yet (a flag per package).
 */
export function decidedPackages(workspace: string) {
  const decided = new Set<string>();
  let block: "permissions" | "allowBuilds" | null = null;
  for (const line of workspace.split("\n")) {
    if (/^\S/.test(line)) {
      block = line.startsWith("permissions:")
        ? "permissions"
        : line.startsWith("allowBuilds:")
          ? "allowBuilds"
          : null;
      continue;
    }
    if (block === null) continue;
    const ending = block === "permissions" ? "" : "\\s+(?:true|false)";
    const match = new RegExp(`^ {2}["']?((?:@[^/\\s"']+/)?[^\\s"':]+)["']?:${ending}\\s*$`).exec(
      line,
    );
    if (match?.[1]) decided.add(match[1]);
  }
  return decided;
}

/**
 * The packages `pnpm-workspace.yaml` blocks: `build: false` in the `permissions` block, `false` in
 * `allowBuilds`. An admin may allow one of them later.
 */
export function blockedPackages(workspace: string) {
  const blocked = new Set<string>();
  let block: "permissions" | "allowBuilds" | null = null;
  let current: string | undefined;
  for (const line of workspace.split("\n")) {
    if (/^\S/.test(line)) {
      block = line.startsWith("permissions:")
        ? "permissions"
        : line.startsWith("allowBuilds:")
          ? "allowBuilds"
          : null;
      current = undefined;
      continue;
    }
    if (block === "allowBuilds") {
      const flag = /^ {2}["']?((?:@[^/\s"']+\/)?[^\s"':]+)["']?:\s+false\s*$/.exec(line);
      if (flag?.[1]) blocked.add(flag[1]);
    } else if (block === "permissions") {
      const entry = /^ {2}["']?((?:@[^/\s"']+\/)?[^\s"':]+)["']?:\s*$/.exec(line);
      if (entry?.[1]) current = entry[1];
      else if (current !== undefined && /^ {4}build:\s+false\s*$/.test(line)) blocked.add(current);
    }
  }
  return blocked;
}

/**
 * The arguments of `pnpm approve-builds` for the packages with an install script that no decision
 * covers: blocked (`!name`) unless an admin allowed it in this change. A package blocked by an
 * earlier change is decided again when an admin allows it now, and only then.
 */
export function scriptDecisions(
  withScripts: string[],
  decided: Set<string>,
  allowed: string[],
  blocked: Set<string> = new Set(),
) {
  const names = [...new Set(withScripts)].filter(
    (name) => !decided.has(name) || (allowed.includes(name) && blocked.has(name)),
  );
  return names.map((name) => (allowed.includes(name) ? name : `!${name}`));
}
