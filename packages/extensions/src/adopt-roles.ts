// The first install of Permissions in a project that already has roles (ADR 0092): the roles of
// `packages/db/src/roles.ts` become those of `data/permissions.json`, so that no person loses the
// role they have and no route that names a role starts to refuse. Nothing is protected yet
// (`tables` stays empty): the rights are chosen afterwards, table by table, in the console.

export const ROLES_FILE = "packages/db/src/roles.ts";
export const PERMISSIONS_ID = "neithly-com/permissions";

/** The names in the `ROLES` list of the file, or none when it lists them in another way. */
export function oldRoleNames(rolesFile: string | undefined): string[] {
  const list = rolesFile?.match(/ROLES\s*=\s*\[([^\]]*)\]/)?.[1];
  if (list === undefined) return [];
  return [...list.matchAll(/"([^"]+)"|'([^']+)'/g)].map((found) => found[1] ?? found[2]!);
}

const slugOf = (name: string) =>
  `r_${name
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")}`;

/**
 * The shipped file of the extension with the old roles added: `admin` and `user` (by their
 * capitals) become the two the file already has, the others go under Admin, and each keeps its name
 * since the code of the project names roles by their names. Returns the text unchanged when there
 * is nothing to add.
 */
export function adoptRoles(shipped: string, rolesFile: string | undefined): string {
  const names = oldRoleNames(rolesFile);
  if (names.length === 0) return shipped;
  const file = JSON.parse(shipped) as {
    roles: { id: string; name: string; system?: boolean; parent?: string }[];
  };
  const taken = new Set(file.roles.map((role) => role.id));
  for (const name of names) {
    if (file.roles.some((role) => role.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
      continue;
    let id = slugOf(name);
    for (let n = 2; taken.has(id) || id === "r_"; n += 1) id = `${slugOf(name)}_${n}`;
    taken.add(id);
    file.roles.push({ id, name, parent: "r_admin" });
  }
  return `${JSON.stringify(file, null, 2)}\n`;
}
