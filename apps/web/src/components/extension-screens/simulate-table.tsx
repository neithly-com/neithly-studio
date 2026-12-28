import { useTranslation } from "react-i18next";

import type { SimulatedExtension } from "#src/api/generated/api.schemas";
import { MARKS } from "#src/components/extension-screens/document-field";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

type Answer = "yes" | "no" | "depends";
type Scope = "group" | "own";
const ACTIONS = ["read", "create", "update", "delete"] as const;

/**
 * What a simulation answered for each table, on the common base: the name of the table is frozen,
 * the four actions follow, then « Comes from » and the cost only where the simulator gives them.
 */
export function SimulateTable({
  label,
  rows,
  sourced,
  costed,
  nameOf,
}: {
  label: string;
  rows: SimulatedExtension["rows"];
  sourced: boolean;
  costed: boolean;
  nameOf: (id: string) => string;
}) {
  const { t } = useTranslation("screens");
  return (
    <TableFrame label={label} room="content" firstWidth="11rem">
      <thead>
        <tr>
          <HeadCell frozen>{t("simulate.table")}</HeadCell>
          {ACTIONS.map((action) => (
            <HeadCell key={action}>{t(`simulate.actions.${action}`)}</HeadCell>
          ))}
          {sourced && <HeadCell>{t("simulate.from.title")}</HeadCell>}
          {costed && <HeadCell>{t("simulate.cost.title")}</HeadCell>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.table}>
            <RowHead className="font-mono">{row.table}</RowHead>
            {ACTIONS.map((action) => (
              <Cell key={action}>
                {action === "read" ? (
                  <Reading row={row} />
                ) : (
                  <Verdict
                    answer={row.actions[action]}
                    scope={row.scopes?.[action]}
                    action={t(`simulate.actions.${action}`)}
                    label={t(`simulate.answers.${row.actions[action]}`, {
                      action: t(`simulate.actions.${action}`),
                    })}
                  />
                )}
              </Cell>
            ))}
            {sourced && (
              <Cell className="text-xs">
                {ACTIONS.flatMap((action) => {
                  const id = row.from?.[action];
                  return id === undefined
                    ? []
                    : [
                        <span key={action} className="block whitespace-nowrap">
                          {t("simulate.from.line", {
                            action: t(`simulate.actions.${action}`),
                            source: nameOf(id),
                          })}
                        </span>,
                      ];
                })}
                {(row.refused?.length ?? 0) > 0 && (
                  <span className="block whitespace-nowrap text-status-waiting">
                    {t("simulate.from.refused", {
                      actions: (row.refused ?? [])
                        .map((action) => t(`simulate.actions.${action}`))
                        .join(", "),
                    })}
                  </span>
                )}
              </Cell>
            )}
            {costed && <Cell>{row.cost && <CostBadge cost={row.cost} />}</Cell>}
          </tr>
        ))}
      </tbody>
    </TableFrame>
  );
}

/**
 * The mark of the scope that narrows a right, as in the table of rights (▲ the group, ■ their own
 * rows), said in words by its tooltip and its name: nothing is spelled out beside it.
 */
function ScopeMark({ scope, label }: { scope: Scope; label: string }) {
  return (
    <Tooltip content={label}>
      <span role="img" aria-label={label} className="inline-flex items-center">
        <span
          aria-hidden
          className={cn(
            "size-2 bg-status-waiting",
            MARKS[scope === "group" ? "triangle" : "square"],
          )}
        />
      </span>
    </Tooltip>
  );
}

function Verdict({
  answer,
  scope,
  action,
  label,
}: {
  answer: Answer;
  scope?: Scope | undefined;
  action: string;
  label: string;
}) {
  const { t } = useTranslation("screens");
  // Not settled by the role and the profiles: the scope that narrows the right says it, alone.
  if (answer === "depends" && scope) {
    return (
      <ScopeMark
        scope={scope}
        label={t("simulate.scoped", { action, scope: t(`simulate.scope.${scope}`) })}
      />
    );
  }
  return (
    <span aria-label={label} className={answer === "no" ? "text-muted-foreground" : ""}>
      {t(`simulate.verdict.${answer}`)}
    </span>
  );
}

/** « 12 sur 340 », and the words for a count the person decides or Dev could not finish. */
function Reading({
  row,
}: {
  row: {
    count: "exact" | "approximate" | "too-long" | "depends" | "at-most";
    visible: number | null;
    total: number | null;
    actions: { read: Answer };
    scopes?: { read?: Scope | undefined } | undefined;
  };
}) {
  const { t } = useTranslation("screens");
  if (row.count === "depends") {
    // Nobody chosen: the mark of the scope that narrows the read, then the rows there are.
    const scope = row.scopes?.read;
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        {scope && (
          <ScopeMark
            scope={scope}
            label={t("simulate.scoped", {
              action: t("simulate.actions.read"),
              scope: t(`simulate.scope.${scope}`),
            })}
          />
        )}
        {row.total !== null && (
          <span>{t(scope ? "simulate.ofTotal" : "simulate.total", { total: row.total })}</span>
        )}
      </span>
    );
  }
  if (row.count === "at-most") {
    return (
      <span className="whitespace-nowrap">
        {t("simulate.atMost", { visible: row.visible, total: row.total })}
      </span>
    );
  }
  if (row.count === "too-long") return <span>{t("simulate.rowTooLong")}</span>;
  const said = t("simulate.visibleOfTotal", { visible: row.visible, total: row.total });
  return (
    <span className="whitespace-nowrap">{row.count === "approximate" ? `≈ ${said}` : said}</span>
  );
}

/** What a count cost, as the accepted mockup: « index ✓ 0,4 ms », or « sans index ⚠ 62 ms ». */
function CostBadge({ cost }: { cost: { index: "used" | "none" | "unknown"; ms: number } }) {
  const { t, i18n } = useTranslation("screens");
  const ms = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(cost.ms);
  return (
    <span
      className={
        cost.index === "none"
          ? "rounded border border-status-waiting px-1.5 py-0.5 text-xs whitespace-nowrap text-status-waiting"
          : cost.index === "used"
            ? "border-status-passed text-status-passed rounded border px-1.5 py-0.5 text-xs whitespace-nowrap"
            : "rounded border px-1.5 py-0.5 text-xs whitespace-nowrap text-muted-foreground"
      }
    >
      {t(`simulate.cost.${cost.index}`, { ms })}
    </span>
  );
}
