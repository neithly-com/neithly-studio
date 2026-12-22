import type { DbOperation } from "@repo/element-index";

/** Whether the one condition of the query is the `id` of its row. */
export function soughtById({ where }: Pick<DbOperation, "where">) {
  if (!where || "code" in where) return false;
  const [only, ...others] = where.conditions;
  return (
    others.length === 0 &&
    only !== undefined &&
    "column" in only &&
    only.column === "id" &&
    only.operator === "eq"
  );
}
