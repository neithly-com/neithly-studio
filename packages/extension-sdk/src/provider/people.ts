/** A person of the table of type Users, as the application lets them in or not. */
export type KnownPerson = { id: string; name: string | null; blocked: boolean };

/**
 * The people of the project, when one of its tables has the type Users (ADR 0100). Here without
 * Drizzle: a project with no database has this file, and `../table/people` reads the table.
 */
export type ProjectPeople = {
  /** Which table and which of its columns, by their names in the database; none without the type. */
  table(): { name: string; id: string; displayName: string[]; blocked: string[] } | undefined;
  /** Whether an extension works on that table: the ids it gives are those of its rows. */
  isAskedBy(extension: string): boolean;
  /** `undefined` for no one: an id of the wrong form is, with no query. */
  find(db: unknown, id: string): Promise<KnownPerson | undefined>;
  /** Writes every column linked as `blocked`, those of all the extensions. */
  block(db: unknown, id: string, blocked: boolean): Promise<KnownPerson | undefined>;
};

/** The table the tool gives a project whose people sign in (ADR 0069), before it has one of its own. */
const TOOL_TABLE = "auth_users";

/** Whether the people are in a table of the project, and not in the one the tool copies callers into. */
export const inOwnTable = (people: ProjectPeople) => {
  const table = people.table();
  return table !== undefined && table.name !== TOOL_TABLE;
};
