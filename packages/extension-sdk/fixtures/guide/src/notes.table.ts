import { table } from "@neithly-com/sdk/table";
import { integer, text, timestamp, uuid } from "drizzle-orm/pg-core";

// A table is a Drizzle table. The tool puts the name of the extension before `notes` in the project.
export const notes = table("notes", {
  id: uuid().primaryKey().defaultRandom(),
  text: text().notNull(),
  words: integer().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
