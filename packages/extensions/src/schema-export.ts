/**
 * The schema of the database with the line that exports the tables of the extensions. The empty
 * export that made a project with no table a module is dropped: beside a real export the lint of
 * the project refuses it.
 */
export function withExtensionsExport(schema: string) {
  const own = schema.replace(/^export \{\};\n?/m, "");
  const separator = own === "" || own.endsWith("\n") ? "" : "\n";
  return `${own}${separator}export * from "./extensions";\n`;
}
