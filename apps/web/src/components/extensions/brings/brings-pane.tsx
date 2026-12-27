import { normalRoute } from "@repo/element-index";
import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, Blocks, KeyRound, Table2, Workflow, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { WorkflowStrip } from "#src/components/extensions/brings/workflow-strip";
import { typeWords } from "#src/components/extensions/table-names";
import type { Picked } from "#src/components/extensions/what-it-brings";
import { MethodPill } from "#src/components/routes";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { cronSaid } from "#src/lib/schedule-said";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

function Head({
  icon: Icon,
  tone,
  title,
  right,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon aria-hidden className={cn("size-4 shrink-0", tone)} />
      <h4 className="min-w-0 truncate text-base font-semibold">{title}</h4>
      {right !== undefined && (
        <span className="ml-auto flex shrink-0 items-center gap-2">{right}</span>
      )}
    </div>
  );
}

const Pill = ({ children }: { children: ReactNode }) => (
  <span className="shrink-0 rounded-full border px-2 text-xs leading-5 text-muted-foreground">
    {children}
  </span>
);

function Facts({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">{children}</dl>
  );
}

const Fact = ({ term, children }: { term: string; children: ReactNode }) => (
  <>
    <dt className="text-muted-foreground">{term}</dt>
    <dd className="min-w-0">{children}</dd>
  </>
);

const Origin = ({ file }: { file: string }) => {
  const { t } = useTranslation("extensions");
  return <p className="text-xs text-muted-foreground">{t("add.definedIn", { file })}</p>;
};

/**
 * The pane beside the list of what an extension brings: one preview per kind, made of what the plan
 * and the reader of workflows give, never of code run. What the extension no longer has, or a
 * workflow the reader did not understand all of, is said so, and nothing is drawn.
 */
export function BringsPane({ preview, pick }: { preview: ExtensionPreview; pick: Picked }) {
  const { t, i18n } = useTranslation("extensions");
  const { t: creating } = useTranslation("creating");
  const gone = <p className="text-sm text-muted-foreground">{t("bringsTab.gone")}</p>;
  if (pick.group === "workflows") {
    const workflow = preview.workflows.find(
      (each) => `${each.extension ?? ""}/${each.file}` === pick.key,
    );
    if (workflow === undefined) return gone;
    const trigger =
      workflow.event !== null
        ? { kind: "event" as const, text: workflow.event }
        : workflow.schedule !== null
          ? { kind: "time" as const, text: cronSaid(workflow.schedule, creating, i18n.language) }
          : undefined;
    return (
      <div className="flex flex-col gap-3">
        <Head
          icon={Workflow}
          tone={PLACE_COLOR.violet.text}
          title={workflow.label}
          right={
            trigger === undefined ? undefined : (
              <span className="rounded-full border border-status-waiting/40 px-2 text-xs leading-5 text-status-waiting">
                {trigger.kind === "event"
                  ? t("add.onEvent", { event: trigger.text })
                  : t("add.startsAlone")}
              </span>
            )
          }
        />
        {workflow.drawn === null ? (
          <p className="rounded-md border bg-background p-4 text-sm text-muted-foreground">
            {t("bringsTab.unavailable")}
          </p>
        ) : (
          <WorkflowStrip trigger={trigger} drawn={workflow.drawn} />
        )}
        <Origin file={workflow.file} />
      </div>
    );
  }
  if (pick.group === "events") {
    const event = preview.events.find(
      (each) => `${each.extension ?? ""}/${each.file}` === pick.key,
    );
    if (event === undefined) return gone;
    const listening = preview.workflows.filter((each) => each.event === event.label);
    return (
      <div className="flex flex-col gap-3">
        <Head icon={Zap} tone={PLACE_COLOR.amber.text} title={event.label} />
        <Facts>
          <Fact term={t("bringsTab.starts")}>
            {listening.length === 0 ? (
              <span className="text-muted-foreground">{t("bringsTab.startsNone")}</span>
            ) : (
              <span className="flex flex-wrap gap-1.5">
                {listening.map((each) => (
                  <Pill key={each.file}>{each.label}</Pill>
                ))}
              </span>
            )}
          </Fact>
        </Facts>
        <p className="text-sm text-muted-foreground">{t("bringsTab.eventHint")}</p>
        <Origin file={event.file} />
      </div>
    );
  }
  if (pick.group === "routes") {
    const route = preview.routes.find((each) => `${each.method} ${each.path}` === pick.key);
    if (route === undefined) return gone;
    const address = normalRoute(preview.baseAddress ?? "", route.path);
    const taker = preview.takenRoutes.find(
      (each) => each.method === route.method && each.path === address,
    );
    const prefix = preview.globalPrefix === null ? "" : normalRoute(preview.globalPrefix);
    return (
      <div className="flex flex-col gap-3">
        <Head
          icon={ArrowLeftRight}
          tone={PLACE_COLOR.blue.text}
          title={`${route.method} ${prefix}${address}`}
          right={<MethodPill method={route.method} />}
        />
        <Facts>
          <Fact term={t("bringsTab.address")}>
            <code className="font-mono text-xs">{`${prefix}${address}`}</code>
          </Fact>
          <Fact term={t("bringsTab.takenBy")}>
            {taker === undefined ? (
              <span className="text-muted-foreground">{t("bringsTab.notTaken")}</span>
            ) : (
              <code className="font-mono text-xs">{taker.project.file}</code>
            )}
          </Fact>
        </Facts>
      </div>
    );
  }
  if (pick.group === "tables") {
    const table = preview.renamable.find((each) => each.name === pick.key);
    if (!preview.tables.includes(pick.key)) return gone;
    return (
      <div className="flex flex-col gap-3">
        <Head
          icon={Table2}
          tone={PLACE_COLOR.green.text}
          title={pick.key}
          right={
            table === undefined ? undefined : (
              <span className="text-sm text-muted-foreground">
                {t("bringsTab.columnsOf", { count: table.columns.length })}
              </span>
            )
          }
        />
        {table === undefined ? (
          <p className="text-sm text-muted-foreground">{t("bringsTab.noColumns")}</p>
        ) : (
          <TableFrame
            label={t("bringsTab.columnsTable", { table: pick.key })}
            room="content"
            firstWidth="11rem"
          >
            <thead>
              <tr>
                <HeadCell frozen>{t("bringsTab.column")}</HeadCell>
                <HeadCell width="8rem">{t("bringsTab.kind")}</HeadCell>
              </tr>
            </thead>
            <tbody>
              {table.columns.map((column) => (
                <tr key={column.key}>
                  <RowHead className="font-mono text-xs">{column.name}</RowHead>
                  <Cell className="font-mono text-xs text-status-completed">
                    {typeWords(column.type)}
                  </Cell>
                </tr>
              ))}
            </tbody>
          </TableFrame>
        )}
      </div>
    );
  }
  if (pick.group === "blocks") {
    const block = preview.blocks.find((each) => each.name === pick.key);
    if (block === undefined) return gone;
    return (
      <div className="flex flex-col gap-3">
        <Head
          icon={Blocks}
          tone={PLACE_COLOR.sky.text}
          title={block.name}
          right={
            <span className="text-sm text-muted-foreground">
              {t("bringsTab.block", { category: block.category })}
            </span>
          }
        />
        <p className="text-sm text-muted-foreground">
          {t("bringsTab.blockHint", { category: block.category })}
        </p>
      </div>
    );
  }
  const variable =
    pick.group === "env" ? preview.env.find((each) => each.name === pick.key) : undefined;
  if (variable === undefined) return gone;
  return (
    <div className="flex flex-col gap-3">
      <Head
        icon={KeyRound}
        tone={PLACE_COLOR.slate.text}
        title={variable.name}
        right={variable.secret ? <Pill>{t("bringsTab.secret")}</Pill> : undefined}
      />
      <Facts>
        <Fact term={t("bringsTab.toFill")}>{t("bringsTab.toFillValue")}</Fact>
      </Facts>
    </div>
  );
}
