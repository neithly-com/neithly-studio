import { Lock, Plus } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useReadDevVariables } from "#src/api/generated/api";
import type { DevVariables } from "#src/api/generated/api.schemas";
import { LoadError } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** What the form holds of the variables of Dev, until it is saved. */
export interface VariablesDraft {
  /** By name: the value typed for a variable listed, none while its field is closed. */
  typed: Record<string, string>;
  removed: string[];
  added: { key: number; name: string; value: string }[];
}

export const emptyVariables = (): VariablesDraft => ({ typed: {}, removed: [], added: [] });

/**
 * What the save sends, and for each value sent the field it comes from, for its error. Nothing
 * when nothing changes.
 */
export function variablesChange(draft: VariablesDraft) {
  const set = [
    ...Object.entries(draft.typed)
      .filter(([, value]) => value !== "")
      .map(([name, value]) => ({ field: `variable.${name}`, name, value })),
    ...draft.added
      .filter((row) => row.name.trim() !== "" || row.value !== "")
      .map((row) => ({ field: `added.${row.key}`, name: row.name.trim(), value: row.value })),
  ];
  if (set.length === 0 && draft.removed.length === 0) return undefined;
  return {
    fields: set.map((item) => item.field),
    variables: { set: set.map(({ name, value }) => ({ name, value })), remove: draft.removed },
  };
}

const BADGE = "rounded-md border px-1.5 py-px text-xs";

/**
 * The variables of Dev (ADR 0082): what the code of its APIs expects and what was given. A value
 * is typed here and never shown again.
 */
export function DevVariablesCard({
  projectId,
  environmentId,
  draft,
  errors,
  disabled,
  onChange,
}: {
  projectId: string;
  environmentId: string;
  draft: VariablesDraft;
  errors: Record<string, string | undefined>;
  disabled: boolean;
  onChange: (draft: VariablesDraft) => void;
}) {
  const { t } = useTranslation(["environments", "common"]);
  const id = useId();
  const canWrite = useCanWrite();
  const { data, error, isError, refetch } = useReadDevVariables(projectId, environmentId);
  // Never reused: a row removed takes its key with it.
  const [next, setNext] = useState(0);

  const type = (name: string, value: string | undefined) => {
    const typed = { ...draft.typed };
    if (value === undefined) delete typed[name];
    else typed[name] = value;
    onChange({ ...draft, typed });
  };

  return (
    <section aria-labelledby={id} className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b p-4">
        <h2 id={id} className="text-base font-semibold">
          {t("variables.title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("variables.hint")}</p>
      </div>
      {data === undefined ? (
        isError ? (
          <div className="p-4">
            <LoadError detail={(error as { message?: string }).message} onRetry={() => refetch()}>
              {t("variables.loadError")}
            </LoadError>
          </div>
        ) : (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            {t("variables.loading")}
          </p>
        )
      ) : (
        <ul>
          {data.variables.map((variable) => (
            <VariableRow
              key={variable.name}
              variable={variable}
              value={draft.typed[variable.name]}
              removed={draft.removed.includes(variable.name)}
              error={errors[`variable.${variable.name}`]}
              disabled={disabled}
              canWrite={canWrite}
              onType={(value) => type(variable.name, value)}
              onRemove={(removed) => {
                // What was typed goes with it: sent too, it would be kept.
                const typed = { ...draft.typed };
                delete typed[variable.name];
                onChange({
                  ...draft,
                  typed,
                  removed: removed
                    ? [...draft.removed, variable.name]
                    : draft.removed.filter((name) => name !== variable.name),
                });
              }}
            />
          ))}
        </ul>
      )}
      {canWrite && (
        <div className="flex flex-col gap-3 p-4">
          {draft.added.map((row, at) => {
            const update = (change: Partial<typeof row>) =>
              onChange({
                ...draft,
                added: draft.added.map((other) =>
                  other.key === row.key ? { ...other, ...change } : other,
                ),
              });
            const made = data?.variables.some(
              (variable) => variable.source === "tool" && variable.name === row.name.trim(),
            );
            const problem =
              errors[`added.${row.key}`] ?? (made ? t("variables.toolName") : undefined);
            return (
              <div key={row.key} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={t("variables.newName", { number: at + 1 })}
                    placeholder={t("variables.namePlaceholder")}
                    value={row.name}
                    disabled={disabled}
                    aria-invalid={problem !== undefined}
                    spellCheck={false}
                    className="min-w-40 flex-1 font-mono"
                    onChange={(event) => update({ name: event.target.value })}
                  />
                  <Input
                    aria-label={t("variables.newValue", { number: at + 1 })}
                    placeholder={t("variables.valuePlaceholder")}
                    value={row.value}
                    disabled={disabled}
                    aria-invalid={problem !== undefined}
                    spellCheck={false}
                    className="min-w-40 flex-2"
                    onChange={(event) => update({ value: event.target.value })}
                  />
                  <RemoveButton
                    label={t("variables.drop", { number: at + 1 })}
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        ...draft,
                        added: draft.added.filter((other) => other.key !== row.key),
                      })
                    }
                  />
                </div>
                {problem !== undefined && (
                  <p role="alert" className="text-sm text-destructive">
                    {problem}
                  </p>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                setNext(next + 1);
                onChange({ ...draft, added: [...draft.added, { key: next, name: "", value: "" }] });
              }}
            >
              <Plus aria-hidden />
              {t("variables.add")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("variables.restarts")}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function VariableRow({
  variable,
  value,
  removed,
  error,
  disabled,
  canWrite,
  onType,
  onRemove,
}: {
  variable: DevVariables["variables"][number];
  value: string | undefined;
  removed: boolean;
  error: string | undefined;
  disabled: boolean;
  canWrite: boolean;
  onType: (value: string | undefined) => void;
  onRemove: (removed: boolean) => void;
}) {
  const { t } = useTranslation("environments");
  const { name, source, defined, stored, readBy } = variable;
  const tool = source === "tool";
  // A missing one has its field open at once.
  const field = canWrite && !tool && !removed && (!defined || value !== undefined);
  const state = tool ? "tool" : defined ? "defined" : "missing";

  const locked = (text: ReactNode) => (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span>{text}</span>
    </p>
  );

  return (
    <li className="flex flex-col gap-1.5 border-b p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm break-all">{name}</span>
        <span
          className={cn(
            BADGE,
            state === "missing" && "border-status-failed/30 bg-status-failed/10 text-status-failed",
            state === "defined" &&
              "border-status-completed/30 bg-status-completed/10 text-status-completed",
            state === "tool" && "text-muted-foreground",
          )}
        >
          {t(`variables.state.${state}`)}
        </span>
      </div>
      {tool &&
        locked(
          name === "API_KEY"
            ? t("variables.apiKey")
            : name === "DATABASE_URL"
              ? t("variables.database")
              : t("variables.generated"),
        )}
      {field && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={t("variables.value", { name })}
            placeholder={t("variables.valuePlaceholder")}
            value={value ?? ""}
            disabled={disabled}
            aria-invalid={error !== undefined}
            spellCheck={false}
            className="min-w-40 flex-1"
            onChange={(event) => onType(event.target.value)}
          />
          {defined && (
            <Button type="button" variant="ghost" onClick={() => onType(undefined)}>
              {t("variables.keep", { name })}
            </Button>
          )}
          {!defined && stored && (
            // Kept but no longer opened: given again, or taken back.
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              aria-label={t("variables.removeNamed", { name })}
              onClick={() => onRemove(true)}
            >
              {t("variables.remove")}
            </Button>
          )}
        </div>
      )}
      {!tool && stored && !field && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {locked(removed ? t("variables.removed") : t("variables.kept"))}
          {canWrite && (
            <div className="flex gap-1">
              {removed ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={disabled}
                  aria-label={t("variables.undoNamed", { name })}
                  onClick={() => onRemove(false)}
                >
                  {t("variables.undo")}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    aria-label={t("variables.replaceNamed", { name })}
                    onClick={() => onType("")}
                  >
                    {t("variables.replace")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={disabled}
                    aria-label={t("variables.removeNamed", { name })}
                    onClick={() => onRemove(true)}
                  >
                    {t("variables.remove")}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {error !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!tool && (
        <p className="text-xs text-muted-foreground">
          {readBy.places === 0
            ? t("variables.readByNone")
            : readBy.workflows.length === 0
              ? t("variables.readByCode", { count: readBy.places })
              : t("variables.readByWorkflow", {
                  count: readBy.places,
                  names: readBy.workflows.join(", "),
                })}
        </p>
      )}
    </li>
  );
}
