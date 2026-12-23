// A column the code marks private: a secret, a password hash. The console of the tool hides it by
// default (the admin API says so, `tables[].columns[].private`); the column itself is a column
// like another: it is read, written and exported as ever.

/**
 * Marks a column private: `password_hash: privateColumn(text().notNull())`.
 *
 * Drizzle keeps what a builder is given in its `config`, and hands the same object to the column it
 * builds: the mark rides there, so no registry of tables is needed. A function around the column
 * rather than a method after it, since a builder cannot be given methods.
 */
export function privateColumn<TBuilder extends object>(builder: TBuilder): TBuilder {
  const { config } = builder as { config?: Record<string, unknown> };
  if (config === undefined) throw new Error("privateColumn takes a column: privateColumn(text())");
  config["private"] = true;
  return builder;
}

/** Whether a column of a table was marked by {@link privateColumn}. */
export function isPrivateColumn(column: object): boolean {
  return (column as { config?: Record<string, unknown> }).config?.["private"] === true;
}
