import { Tabs } from "@base-ui/react/tabs";
import type { CodeFlow, IndexedTable, IndexedWorkflow, OutlineNode } from "@repo/element-index";
import { ArrowUpRight, Database, Footprints, Globe, Play, Plus, Trash2, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Markdown } from "#src/components/markdown";
import { Organigram } from "#src/components/organigram/organigram";
import { Pile } from "#src/components/organigram/pile";
import {
  NewRouteDialog,
  ReadRowsDialog,
  RemoveRouteDialog,
  type RouteEdit,
} from "#src/components/route-dialogs";
import { RouteDocumentation } from "#src/components/route-documentation";
import { MethodPill } from "#src/components/routes";
import { Button } from "#src/components/ui/button";
import { DrawerEdge, useDrawerWidth } from "#src/components/ui/drawer-edge";
import { IconButton } from "#src/components/ui/icon-button";
import { TabList } from "#src/components/ui/page-tabs";
import { cn } from "#src/lib/utils";

/**
 * What a flow draws as: the trigger and the outline are the parts a chart reads of a workflow
 * (#510). Nothing here is written, so it takes the settings of none.
 */
function asWorkflow(path: string, flow: CodeFlow): IndexedWorkflow {
  return {
    kind: "workflow",
    path,
    at: flow.at,
    form: "decorator",
    declaredAs: flow.name,
    version: 1,
    trigger: flow.trigger,
    outline: flow.outline,
  } as IndexedWorkflow;
}

/** The width of the list of flows, before the viewer sizes it. */
const LIST_WIDTH = 240;

/** A flow in the list: what starts it, with its colour and its icon, then its name. */
function FlowLabel({ flow }: { flow: CodeFlow }) {
  const { trigger } = flow;
  if (trigger.type === "http") {
    return (
      <>
        <Globe aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {trigger.method && <MethodPill method={trigger.method} />}
        <span className="min-w-0 truncate font-mono text-xs">{trigger.path}</span>
      </>
    );
  }
  const Icon = trigger.type === "event" ? Zap : trigger.type === "manual" ? Play : Footprints;
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate font-mono text-xs">{flow.name}</span>
    </>
  );
}

/**
 * The methods of a function (its steps) or of a controller (its routes), as the flowchart or the
 * stack of a workflow draws them, one at a time: the list of them on the left (R26), and over the
 * chart what documents the one shown, the workflow a route runs. Read only: a part opens its
 * place in the code.
 */
export function FlowCharts({
  path,
  text,
  flows,
  view,
  workflows,
  tables,
  onEdit,
  onShowCode,
  onOpen,
}: {
  path: string;
  text: string;
  flows: CodeFlow[];
  view: "organigram" | "pile";
  /** The workflows of the branch: the one a route runs documents it. */
  workflows?: readonly IndexedWorkflow[];
  /** The tables of the branch: what a route reads, and the routes of a table. */
  tables?: readonly IndexedTable[];
  /** Writes in the controller of a route; none when the file cannot be written. */
  onEdit?: RouteEdit;
  onShowCode: (line: number, character?: number) => void;
  /** Opens the file of a workflow. */
  onOpen?: (path: string) => void;
}) {
  const { t } = useTranslation("editor");
  const [chosen, setChosen] = useState(0);
  const [shown, setShown] = useState<"steps" | "documentation">("steps");
  const [dialog, setDialog] = useState<"new" | "read" | "remove">();
  const size = useDrawerWidth("flows");
  const flow = flows[Math.min(chosen, flows.length - 1)];
  const workflow = useMemo(() => (flow ? asWorkflow(path, flow) : undefined), [path, flow]);
  // The workflow a route runs: `this.workflows.run(Name, …)` in its method. A heuristic on the
  // text: it misses `run<T>(Name` and a name held in a variable, and then says there is none.
  const runName = useMemo(
    () =>
      flow?.trigger.type === "http"
        ? /\.run\(\s*([A-Za-z_$][\w$]*)/.exec(text.slice(flow.at.from, flow.at.to))?.[1]
        : undefined,
    [flow, text],
  );
  const documented = useMemo(
    () =>
      runName === undefined
        ? undefined
        : workflows?.find((candidate) => candidate.declaredAs === runName),
    [runName, workflows],
  );
  if (!flow || !workflow) return null;
  const onSelect = (node: OutlineNode) => onShowCode(node.at.line);
  return (
    <div className="flex h-full min-h-0">
      {(flows.length > 1 || onEdit) && (
        <nav
          aria-label={t("flows.pick")}
          style={{ width: size.width ?? LIST_WIDTH }}
          className="relative flex max-w-[50%] min-w-40 shrink-0 flex-col gap-0.5 overflow-auto border-r p-2"
        >
          <DrawerEdge label={t("flows.width")} size={size} side="right" min={160} />
          {flows.map((each, place) => (
            <button
              key={each.name}
              type="button"
              aria-pressed={each === flow}
              onClick={() => setChosen(place)}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:inset-ring-2 focus-visible:inset-ring-ring",
                each === flow && "bg-accent",
              )}
            >
              <FlowLabel flow={each} />
            </button>
          ))}
          {onEdit && (
            <button
              type="button"
              onClick={() => setDialog("new")}
              className="mt-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:inset-ring-2 focus-visible:inset-ring-ring"
            >
              <Plus aria-hidden className="size-3.5" />
              {t("flows.new.open")}
            </button>
          )}
        </nav>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {flow.trigger.type === "http" && (
          <header className="flex shrink-0 flex-col gap-1.5 border-b px-4 py-3">
            <h2 className="flex min-w-0 items-center gap-2">
              {flow.trigger.method && <MethodPill method={flow.trigger.method} />}
              <span className="min-w-0 truncate font-mono text-sm font-semibold">
                {flow.trigger.path}
              </span>
              {onEdit && (
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  <Button variant="outline" size="sm" onClick={() => setDialog("read")}>
                    <Database aria-hidden className="size-3.5" />
                    {t("flows.read.open")}
                  </Button>
                  <IconButton label={t("flows.remove.open")} onClick={() => setDialog("remove")}>
                    <Trash2 aria-hidden className="size-4" />
                  </IconButton>
                </span>
              )}
            </h2>
            {documented ? (
              <>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  {t("flows.runs")}
                  <button
                    type="button"
                    onClick={() => onOpen?.(documented.path)}
                    className="inline-flex items-center gap-1 rounded font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {documented.name ?? documented.slug ?? documented.declaredAs}
                    <ArrowUpRight aria-hidden className="size-3.5" />
                  </button>
                </p>
                {documented.description ? (
                  <div className="max-h-32 overflow-auto text-sm" data-scroll="">
                    <Markdown source={documented.description} level={3} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("flows.undocumented")}</p>
                )}
              </>
            ) : runName === undefined ? (
              <p className="text-sm text-muted-foreground">{t("flows.noWorkflow")}</p>
            ) : (
              // It runs one the project does not list (yet): its name is all there is to say.
              <p className="text-sm text-muted-foreground">
                {t("flows.runs")} <span className="font-mono text-foreground">{runName}</span>
              </p>
            )}
          </header>
        )}
        {flow.trigger.type === "http" && (
          <Tabs.Root
            value={shown}
            onValueChange={(value) => setShown(value)}
            className="shrink-0 px-4"
          >
            <TabList
              label={t("flows.tabs")}
              tabs={[
                { value: "steps", label: t("flows.steps") },
                { value: "documentation", label: t("flows.documentation") },
              ]}
            />
          </Tabs.Root>
        )}
        <div className="min-h-0 flex-1">
          {flow.trigger.type === "http" && shown === "documentation" ? (
            <RouteDocumentation
              // What the code says now, after a write or a change in the Code view, starts the fields again.
              key={`${flow.name}:${flow.doc?.summary}:${flow.doc?.description}`}
              doc={flow.doc}
              route={flow.name}
              onEdit={onEdit}
            />
          ) : view === "organigram" ? (
            <Organigram
              key={flow.name}
              workflow={workflow}
              text={text}
              selected={undefined}
              onSelect={onSelect}
            />
          ) : (
            <Pile
              key={flow.name}
              workflow={workflow}
              text={text}
              selected={undefined}
              onSelect={onSelect}
            />
          )}
        </div>
      </div>
      {onEdit && (
        <>
          <NewRouteDialog
            open={dialog === "new"}
            onOpenChange={(open) => setDialog(open ? "new" : undefined)}
            tables={tables ?? []}
            onEdit={onEdit}
          />
          <ReadRowsDialog
            open={dialog === "read"}
            onOpenChange={(open) => setDialog(open ? "read" : undefined)}
            tables={tables ?? []}
            route={flow.name}
            onEdit={onEdit}
          />
          <RemoveRouteDialog
            open={dialog === "remove"}
            onOpenChange={(open) => setDialog(open ? "remove" : undefined)}
            route={flow.name}
            onEdit={onEdit}
          />
        </>
      )}
    </div>
  );
}
