import { createColumnHelper } from "@tanstack/react-table";

import type { AdminRunsRunsItem } from "#src/api/generated/api.schemas";
import { RunStatusLabel } from "#src/components/status";
import { Elapsed, Time } from "#src/components/time";
import { CutText } from "#src/components/ui/cut-text";
import { Tooltip } from "#src/components/ui/tooltip";
import { i18n } from "#src/i18n/i18n";
import { type SOURCE_WORDS } from "#src/i18n/source";
import { layoutFeatures } from "#src/lib/data/table-layout";
import { shortId } from "#src/lib/format";
import { runStatus } from "#src/lib/runs/runs";
import { cn } from "#src/lib/utils";

/** The key of the layout of the table in the preferences. */
export const RUNS_TABLE = "runs";

const helper = createColumnHelper<typeof layoutFeatures, AdminRunsRunsItem>();

// One size for what is mono in a row: the workflow, the version, the id, the duration.
const MONO = "font-mono text-[0.8rem]";

/** The name of a column, read as it is shown: the columns are made once, the language changes. */
const named = (column: keyof typeof SOURCE_WORDS.runs.columns) => ({
  get label() {
    return i18n.t(`runs:columns.${column}`);
  },
});

/**
 * The columns a viewer may hide, move, size and pin; what each one says of a run; its name, once.
 * In their default order and width, the status, the workflow, the start and the duration of a run
 * stay in sight beside the chosen run on a laptop (about 600 px); its ids come after. All of them,
 * with the column of the menus (788 px), fit beside it from 1440 px (793 px, a scroll bar beside
 * the page): the status holds its words but the longest, the workflow a slug of 15 characters.
 */
/** The tooltip of a workflow named by its name: « name · slug », whole where its cell cuts it. */
export const titleOf = (slug: string, names: ReadonlyMap<string, string> | undefined) => {
  const name = names?.get(slug);
  return name === undefined || name === slug ? slug : `${name} · ${slug}`;
};

export const RUN_COLUMNS = helper.columns([
  helper.accessor("status", {
    id: "status",
    size: 150,
    meta: named("status"),
    // Its word, whole in its tooltip when the column cuts it.
    cell: (info) => (
      <Tooltip content={runStatus(info.getValue()).label}>
        <span>
          <RunStatusLabel status={info.getValue()} />
        </span>
      </Tooltip>
    ),
  }),
  helper.accessor("workflow", {
    id: "workflow",
    size: 144,
    meta: named("workflow"),
    // Its name, as the list of the workflows shows it (the table's `names`); its slug in its
    // tooltip, and in its place for a workflow no longer described.
    cell: (info) => {
      const slug = info.getValue();
      const names = (info.table.options.meta as { names?: ReadonlyMap<string, string> } | undefined)
        ?.names;
      return (
        <Tooltip content={titleOf(slug, names)}>
          <span>{names?.get(slug) ?? slug}</span>
        </Tooltip>
      );
    },
  }),
  helper.accessor("createdAt", {
    id: "createdAt",
    size: 150,
    meta: named("createdAt"),
    cell: (info) => <Time value={info.getValue()} />,
  }),
  helper.display({
    id: "duration",
    size: 96,
    meta: named("duration"),
    cell: ({ row }) => (
      <CutText
        className={cn(MONO, row.original.finishedAt === null && "text-muted-foreground")}
        title={row.original.finishedAt === null ? i18n.t("runs:columns.unfinished") : undefined}
      >
        <Elapsed from={row.original.createdAt} to={row.original.finishedAt} />
      </CutText>
    ),
  }),
  helper.accessor("id", {
    id: "id",
    size: 128,
    meta: named("id"),
    cell: (info) => (
      <Tooltip content={info.getValue()}>
        <code className={cn(MONO, "text-muted-foreground")}>{shortId(info.getValue())}</code>
      </Tooltip>
    ),
  }),
  helper.accessor("version", {
    id: "version",
    size: 72,
    meta: named("version"),
    cell: (info) => <span className={cn(MONO, "text-muted-foreground")}>v{info.getValue()}</span>,
  }),
  helper.accessor("finishedAt", {
    id: "finishedAt",
    size: 150,
    meta: named("finishedAt"),
    cell: (info) => <Time value={info.getValue()} />,
  }),
  helper.accessor("wakeAt", {
    id: "wakeAt",
    size: 150,
    meta: named("wakeAt"),
    cell: (info) => <Time value={info.getValue()} mayBeAhead />,
  }),
]);

export const RUN_COLUMN_IDS: readonly string[] = RUN_COLUMNS.map((column) => column.id!);
export const DEFAULT_HIDDEN: readonly string[] = ["finishedAt", "wakeAt"];
