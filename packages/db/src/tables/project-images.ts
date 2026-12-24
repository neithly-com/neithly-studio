import { customType, primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { projectsTable } from "./projects";

/** A file kept as bytes (`bytea`): the image of a project, small enough to live in the database. */
const bytes = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

/**
 * An image a project carries: the banner at the top of its page, or its icon, in place of one of
 * the console's. In a table of its own, apart from `projects`, so that the list of the projects
 * never reads the bytes: it only learns, from `updatedAt`, that there is one.
 */
export const projectImagesTable = snakeCase.table(
  "project_images",
  {
    projectId: uuid()
      .notNull()
      .references(() => projectsTable.id, { onDelete: "cascade" }),
    /** `banner` or `icon`. */
    kind: text().notNull(),
    contentType: text().notNull(),
    data: bytes().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.kind] })],
);
