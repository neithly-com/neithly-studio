import { sql } from "drizzle-orm";
import { boolean, serial, snakeCase, text, uniqueIndex } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table(
  "clients",
  {
    id: serial().primaryKey(),
    prenom: text(),
    nom: text(),
    courriel: text().notNull(),
    bloque: boolean(),
  },
  (table) => [uniqueIndex("clients_courriel_lower_unique").on(sql`lower(${table.courriel})`)],
);
