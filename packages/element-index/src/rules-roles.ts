// The roles of a project that has the Permissions extension (ADR 0092): they live in its rules file,
// not in `ROLES`. The editor offers them in the same fields, and a role typed there is added to the
// file under Admin, with an id that never changes.

const slugOf = (name: string) =>
  `r_${name
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")}`;

/** The names of the roles of the rules file, or undefined when it cannot be read. */
export function rolesOfRules(text: string): string[] | undefined {
  try {
    const roles = (JSON.parse(text) as { roles?: unknown }).roles;
    if (!Array.isArray(roles)) return undefined;
    return roles.flatMap((role: { name?: unknown }) =>
      typeof role?.name === "string" ? [role.name] : [],
    );
  } catch {
    return undefined;
  }
}

/** The rules file with the roles of `names` it lacks added under Admin; why not, when it cannot. */
export function withRulesRoles(
  text: string,
  names: readonly string[],
): { text: string } | { refused: string } {
  let file: { roles?: { id: string; name: string; parent?: string }[] } & Record<string, unknown>;
  try {
    file = JSON.parse(text) as typeof file;
  } catch {
    return { refused: "data/permissions.json cannot be read" };
  }
  if (!Array.isArray(file.roles)) return { refused: "data/permissions.json has no list of roles" };
  const roles = [...file.roles];
  const taken = new Set(roles.map((role) => role.id));
  for (const name of names) {
    if (
      roles.some(
        (role) =>
          typeof role.name === "string" &&
          role.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      continue;
    }
    let id = slugOf(name);
    for (let n = 2; taken.has(id) || id === "r_"; n += 1) id = `${slugOf(name)}_${n}`;
    taken.add(id);
    roles.push({ id, name, parent: "r_admin" });
  }
  if (roles.length === file.roles.length) return { text };
  return { text: `${JSON.stringify({ ...file, roles }, null, 2)}\n` };
}
