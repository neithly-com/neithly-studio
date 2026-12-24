import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { useQuery } from "@tanstack/react-query";
import { Check, CircleHelp, Minus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useSimulateExtension } from "#src/api/generated/api";
import { Consequence } from "#src/components/confirmation";
import { documentQuery, type Where } from "#src/components/extension-screens/document-field";
import { Button } from "#src/components/ui/button";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { readAt } from "#src/lib/extension-screens";

type Source = NonNullable<Extract<ExtensionScreenComponent, { type: "simulate" }>["profiles"]>;
type Answer = "yes" | "no" | "depends";
const ACTIONS = ["read", "create", "update", "delete"] as const;

/** The elements of a list of a document, possibly another extension's (only if it shares it). */
function useChoices(where: Where, source: Source | undefined) {
  const from = { ...where, extension: source?.extension ?? where.extension };
  const shared =
    source?.extension === undefined ||
    source.extension === where.extension ||
    where.documents
      .find((one) => one.extension === source.extension)
      ?.declarations.some((one) => one.file === source.document && one.shared);
  const read = useQuery({
    ...documentQuery(from, source?.document ?? ""),
    enabled: source !== undefined && shared === true,
  });
  const found = source && shared ? readAt(read.data?.value, source.path) : undefined;
  return (Array.isArray(found) ? found : []).flatMap((element) => {
    const value = source ? readAt(element, source.key) : undefined;
    const label = source ? readAt(element, source.title) : undefined;
    return typeof value === "string" && typeof label === "string" ? [{ value, label }] : [];
  });
}

function Verdict({ answer, label }: { answer: Answer; label: string }) {
  const Icon = answer === "yes" ? Check : answer === "no" ? Minus : CircleHelp;
  return (
    <span
      role="img"
      aria-label={label}
      className={
        answer === "yes"
          ? "text-status-completed"
          : answer === "no"
            ? "text-muted-foreground"
            : "text-status-waiting"
      }
    >
      <Icon aria-hidden className="size-4" />
    </span>
  );
}

/**
 * What a role and some profiles could do on Dev, counted there by the code of the extension
 * (ADR 0090): numbers only. It says which rules were counted, and gives up when Dev takes too long.
 */
export function SimulateView({
  component,
  where,
}: {
  component: Extract<ExtensionScreenComponent, { type: "simulate" }>;
  where: Where;
}) {
  const { t, i18n } = useTranslation("screens");
  const roles = useChoices(where, component.roles);
  const profiles = useChoices(where, component.profiles);
  const [role, setRole] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [person, setPerson] = useState("");
  const simulate = useSimulateExtension();
  const chosen = role || roles[0]?.value || "";
  const result = simulate.data;
  return (
    <section
      aria-label={sayIn(i18n.language, component.title, where.messages)}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm">
          {t("simulate.role")}
          <Select className="w-48" value={chosen} onChange={(event) => setRole(event.target.value)}>
            {roles.map((one) => (
              <option key={one.value} value={one.value}>
                {one.label}
              </option>
            ))}
          </Select>
        </label>
        {profiles.length > 0 && (
          <div role="group" aria-label={t("simulate.profiles")} className="flex flex-wrap gap-1.5">
            {profiles.map((one) => (
              <ToggleChip
                key={one.value}
                pressed={picked.includes(one.value)}
                onPressedChange={(on) =>
                  setPicked(on ? [...picked, one.value] : picked.filter((x) => x !== one.value))
                }
              >
                {one.label}
              </ToggleChip>
            ))}
          </div>
        )}
        {component.person && (
          <label className="flex flex-col gap-1 text-sm">
            {t("simulate.person")}
            <Input className="w-48" value={person} onChange={(e) => setPerson(e.target.value)} />
          </label>
        )}
        <Button
          size="sm"
          disabled={chosen === "" || simulate.isPending}
          onClick={() =>
            simulate.mutate({
              projectId: where.projectId,
              data: {
                branch: where.branch,
                extension: where.extension,
                role: chosen,
                profiles: picked,
                ...(person.trim() === "" ? {} : { person: person.trim() }),
              },
            })
          }
        >
          {t("simulate.run")}
        </Button>
      </div>
      {simulate.isError && (
        <p role="alert" className="text-sm text-status-failed">
          {t("simulate.failed")}
        </p>
      )}
      {result && (
        <>
          <Consequence tone={result.draftChanges > 0 ? "warning" : "note"}>
            {t("simulate.rules")}
            {result.draftChanges > 0 && ` ${t("simulate.drafts", { count: result.draftChanges })}`}
          </Consequence>
          {result.tooLong ? (
            <Consequence tone="warning">{t("simulate.tooLong")}</Consequence>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-normal">{t("simulate.table")}</th>
                  <th className="px-3 py-2 font-normal">{t("simulate.rows")}</th>
                  {ACTIONS.map((action) => (
                    <th key={action} className="px-3 py-2 font-normal">
                      {t(`simulate.actions.${action}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.table} className="border-t">
                    <td className="px-3 py-2 font-mono">{row.table}</td>
                    <td className="px-3 py-2">
                      {row.count === "depends"
                        ? t("simulate.dependsOnPerson")
                        : row.count === "too-long"
                          ? t("simulate.rowTooLong")
                          : `${row.count === "approximate" ? "≈ " : ""}${row.visible} / ${row.total}`}
                    </td>
                    {ACTIONS.map((action) => (
                      <td key={action} className="px-3 py-2">
                        <Verdict
                          answer={row.actions[action]}
                          label={t(`simulate.answers.${row.actions[action]}`, {
                            action: t(`simulate.actions.${action}`),
                          })}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
