import type { AdminRowsRowsItem, AdminTablesTablesItem } from "#src/api/generated/api.schemas";

/** The table the tool gives a project whose people sign in (ADR 0069), which alone has their role. */
export const TOOL_PEOPLE_TABLE = "auth_users";

/**
 * The first revision whose admin API says which table holds the people: from this one on any other has
 * none, `auth_users` included.
 */
export const PEOPLE_SAID_REVISION = 30;

type PeopleColumns = NonNullable<AdminTablesTablesItem["people"]>;
/** What a project older than revision 30 has: it says nothing, and its people are in that table. */
const TOOL_COLUMNS: PeopleColumns = { id: "id", displayName: ["name"], blocked: ["blocked"] };

/** The columns that say who the people of `table` are, when it holds those who sign in (ADR 0100). */
export const peopleColumns = (table: AdminTablesTablesItem) =>
  table.people ?? (table.name === TOOL_PEOPLE_TABLE ? TOOL_COLUMNS : undefined);

/**
 * Whether the table of the people is known. When the tables could not be read, a project older than
 * revision 30 still has them in `auth_users`; one that did not answer is not known to be older.
 */
export function findsPeople(
  tables: { data: unknown; isError: boolean },
  health: {
    data: { applications: readonly { revision: number | null }[] } | undefined;
    isPending: boolean;
  },
): "found" | "unread" | "waiting" {
  if (tables.data !== undefined) return "found";
  if (!tables.isError) return "waiting";
  const revisions = (health.data?.applications ?? []).flatMap(({ revision }) => revision ?? []);
  if (revisions.length > 0 && revisions.every((revision) => revision < PEOPLE_SAID_REVISION)) {
    return "found";
  }
  return health.isPending ? "waiting" : "unread";
}

/** The table of the people: that of the project, whatever its name, else that of the tool. */
export function peopleTableOf(tables: readonly AdminTablesTablesItem[]) {
  const own = tables.find((table) => table.people);
  return { name: own?.name ?? TOOL_PEOPLE_TABLE, columns: own?.people ?? TOOL_COLUMNS, table: own };
}

/** A person as they are called, or their id when nothing is. */
export function personSaid({ id, displayName }: PeopleColumns, row: AdminRowsRowsItem) {
  const parts = displayName.map((name) => row[name]).filter((part) => typeof part === "string");
  return parts.join(" ").trim() || String(row[id]);
}
