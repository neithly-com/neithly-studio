import { servesFeature } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useReadEnvironmentHealth } from "#src/api/generated/api";
import {
  actionsOf,
  type Choice,
  type ColumnBlocker,
  valueProblem,
} from "#src/components/migration-fix/fix-choices";
import { FixValueField } from "#src/components/migration-fix/fix-value-field";
import { Select } from "#src/components/ui/select";
import { TypeBadge } from "#src/components/ui/type-badge";
import { duplicateRowsLink } from "#src/lib/data/duplicate-link";
import type { EnvironmentPlace } from "#src/lib/links";

/**
 * Whether the environment serves the filter that opens the rows (revision 29): an older project
 * keeps the count of a duplicate, and no link.
 */
function useOpensRows(place: EnvironmentPlace) {
  const health = useReadEnvironmentHealth(place.projectId, place.environmentId, {
    query: { retry: false },
  });
  return (health.data?.applications ?? []).some(
    (application) =>
      application.state === "up" &&
      application.features !== undefined &&
      servesFeature({ features: application.features }, "rows.duplicates"),
  );
}

/** One column Dev would refuse: what is wrong, what to do about it, and what that does. */
export function FixBlockerRow({
  blocker,
  choice,
  place,
  disabled,
  onChange,
}: {
  blocker: ColumnBlocker;
  choice: Choice;
  place: EnvironmentPlace;
  disabled: boolean;
  onChange: (next: Partial<Choice>) => void;
}) {
  const { t } = useTranslation("fixMigration");
  const opensRows = useOpensRows(place);
  const actions = actionsOf(blocker);
  const duplicate = blocker.kind === "duplicate";
  return (
    <tr className="border-b last:border-b-0">
      <td className="px-3 py-2">
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium">{blocker.column}</span>
          {blocker.kind === "duplicate" ? (
            <span className="rounded border px-1.5 text-xs text-muted-foreground">
              {t("uniqueBadge")}
            </span>
          ) : (
            <TypeBadge type={blocker.type} />
          )}
        </span>
      </td>
      <td className="px-3 py-2 text-muted-foreground">
        {blocker.kind === "duplicate"
          ? t(blocker.ignoreCase ? "problem.duplicateCase" : "problem.duplicate", {
              count: blocker.rows,
            })
          : t(`problem.${blocker.kind}`, { count: blocker.rows, type: blocker.type })}
      </td>
      <td className="px-3 py-2">
        <Select
          aria-label={t("action.label", { column: blocker.column })}
          wrapperClassName="w-full"
          value={choice.action}
          disabled={disabled || actions.length === 1}
          onChange={(event) => {
            const action = actions.find((one) => one === event.target.value);
            if (action !== undefined) onChange({ action });
          }}
        >
          {actions.map((action) => (
            <option key={action} value={action}>
              {t(`action.${action}`)}
            </option>
          ))}
        </Select>
      </td>
      <td className="px-3 py-2">
        {choice.action === "value" && blocker.kind !== "duplicate" ? (
          <FixValueField
            blocker={blocker}
            value={choice.value}
            invalid={valueProblem(blocker, choice.value) !== undefined}
            onChange={(value) => onChange({ value })}
          />
        ) : (
          <span className="flex flex-col gap-1 text-muted-foreground">
            {blocker.kind === "duplicate" && opensRows && (
              <Link
                {...duplicateRowsLink(
                  place,
                  blocker.table,
                  blocker.columns,
                  blocker.ignoreCase === true,
                )}
                className="w-fit text-foreground underline underline-offset-2"
              >
                {t("viewRows")}
              </Link>
            )}
            {choice.action === "undo"
              ? t(duplicate ? "effect.uniqueUndone" : "effect.undone")
              : blocker.kind === "reference" && blocker.rows > 0
                ? t("effect.optionalLoses", { count: blocker.rows, column: blocker.column })
                : t("effect.optionalEmpty")}
          </span>
        )}
      </td>
    </tr>
  );
}
