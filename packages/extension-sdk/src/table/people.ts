import { getTableName, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import type { KnownPerson, ProjectPeople } from "../provider/people";
import { identifierKind } from "./identifier";
import { type Db, displayNameOf } from "./linked-rows";
import { types } from "./project";
import type { LinkedTable } from "./table-types";

/** The need whose meaning the application knows: a person it is true of is refused. */
const BLOCKED = "blocked";

/** The columns linked as `blocked`, once each: two extensions may share one. */
const blockedOf = ({ columns }: LinkedTable): AnyPgColumn[] => [
  ...new Set(
    Object.values(columns).flatMap(({ [BLOCKED]: column }) =>
      column?.getSQLType() === "boolean" ? [column] : [],
    ),
  ),
];

const selected = (users: LinkedTable) => ({
  id: sql<string>`${users.id}::text`,
  name: displayNameOf(users),
  blocked: sql<boolean>`(${sql.join(
    [sql`false`, ...blockedOf(users).map((column) => sql`coalesce(${column}, false)`)],
    sql` or `,
  )})`,
});

/** The people of the table of type Users, for what the application asks before it lets one in. */
export const people: ProjectPeople = {
  table() {
    const { users } = types;
    return (
      users && {
        name: getTableName(users.table),
        id: users.id.name,
        displayName: users.name.map((column) => column.name),
        blocked: blockedOf(users).map((column) => column.name),
      }
    );
  },
  isAskedBy: (extension) => Object.hasOwn(types.users?.columns ?? {}, extension),
  async find(db, id) {
    const { users } = types;
    if (!users || !identifierKind(users.id).accepts(id)) return undefined;
    const [person] = await (db as Db)
      .select(selected(users))
      .from(users.table)
      .where(sql`${users.id} = ${id}`);
    return person as KnownPerson | undefined;
  },
  async block(db, id, blocked) {
    const { users } = types;
    const columns = users ? blockedOf(users) : [];
    if (!users || columns.length === 0) throw new Error("No column says who is blocked");
    if (!identifierKind(users.id).accepts(id)) return undefined;
    // Drizzle writes a column by its name in the code of the table, not in the database.
    const written = Object.entries(users.table)
      .filter(([, column]) => columns.includes(column as AnyPgColumn))
      .map(([name]) => [name, blocked]);
    const [person] = await (db as Db)
      .update(users.table)
      .set(Object.fromEntries(written))
      .where(sql`${users.id} = ${id}`)
      .returning(selected(users));
    return person as KnownPerson | undefined;
  },
};
