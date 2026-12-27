import { servesAdmin } from "@repo/schemas";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Table2, Trash2, Workflow } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListEnvironmentRowsQueryOptions,
  resetTestDatabase,
  useReadEnvironmentTables,
} from "#src/api/generated/api";
import type { Environment, Project } from "#src/api/generated/api.schemas";
import { TypedConfirmation } from "#src/components/typed-confirmation";
import { Button } from "#src/components/ui/button";
import { WritersOnly } from "#src/components/writers-only";

/**
 * Empties the database of Dev through the test mode of one of its APIs, which share it: the tool
 * has no other way into it (ADR 0020).
 */
export function DevReset({ project, environment }: { project: Project; environment: Environment }) {
  const { t } = useTranslation("environments");
  const id = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const api = project.applications.find(
    (application) =>
      servesAdmin(application) &&
      environment.deployments.some((one) => one.applicationId === application.id),
  );
  // Counted only while the dialog is open: a page of one row of each table says its total.
  const tables = useReadEnvironmentTables(project.id, environment.id, {
    query: { enabled: open },
  });
  const names = tables.data?.tables.map((table) => table.name) ?? [];
  const counts = useQueries({
    queries: names.map((table) =>
      getListEnvironmentRowsQueryOptions(project.id, environment.id, table, { limit: 1 }),
    ),
  });
  const total = counts.reduce((sum, count) => sum + (count.data?.total ?? 0), 0);
  const counted = tables.data !== undefined && counts.every((count) => count.data !== undefined);
  if (!api) return null;
  const where = environment.name;
  return (
    <WritersOnly>
      <section
        aria-labelledby={id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={id} className="text-base font-semibold">
            {t("reset.title", { where })}
          </h2>
          <p role="status" className="text-sm text-muted-foreground">
            {environment.protected
              ? t("reset.protected")
              : done
                ? t("reset.done")
                : t("reset.hint", { where })}
          </p>
        </div>
        <Button
          type="button"
          variant="destructive"
          disabled={environment.protected}
          onClick={() => {
            setDone(false);
            setOpen(true);
          }}
        >
          <Trash2 aria-hidden />
          {t("reset.open")}
        </Button>
      </section>
      <TypedConfirmation
        open={open}
        onClose={() => setOpen(false)}
        title={t("reset.question", { where })}
        name={where}
        lines={[
          {
            key: "rows",
            icon: Table2,
            name: counted
              ? t("reset.rows", { tables: t("reset.tables", { count: names.length }) })
              : t("reset.rowsUncounted"),
            note: t("reset.rowsNote"),
            tag: counted
              ? t("reset.rowsErased", { rows: t("reset.rowCount", { count: total }) })
              : t("reset.erased"),
          },
          { key: "runs", icon: Workflow, name: t("reset.runs"), tag: t("reset.erased") },
          { key: "kept", icon: ShieldCheck, name: t("reset.kept"), tag: t("reset.unchanged") },
        ]}
        action={
          <>
            <Trash2 aria-hidden />
            {t("reset.confirm")}
          </>
        }
        onConfirm={async () => {
          await resetTestDatabase(project.id, environment.id, api.id);
          setDone(true);
          void queryClient.invalidateQueries();
        }}
      />
    </WritersOnly>
  );
}
