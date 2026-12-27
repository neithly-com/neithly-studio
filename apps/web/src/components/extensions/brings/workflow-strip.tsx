import { Clock, type LucideIcon, Send, Workflow, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

type Drawn = NonNullable<ExtensionPreview["workflows"][number]["drawn"]>;

function Node({
  icon: Icon,
  tone,
  title,
  caption,
  start,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  caption: string;
  start?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-md border bg-card px-3 py-1.5 text-sm",
        start && "border-status-waiting/60",
      )}
    >
      <Icon aria-hidden className={cn("size-4 shrink-0", tone)} />
      <span className="flex flex-col leading-tight">
        <span className="max-w-44 truncate">{title}</span>
        <span className="text-xs text-muted-foreground">{caption}</span>
      </span>
    </div>
  );
}

/**
 * What a workflow does, in order, as the reader of the code understood it: what starts it, then each
 * step, pause, wait and event it sends. A line, not a graph: the reader draws only a body it
 * understands all of, and that body has no branch.
 */
export function WorkflowStrip({
  trigger,
  drawn,
}: {
  /** What starts it, already said; undefined when nothing the extension declares does. */
  trigger: { kind: "event" | "time"; text: string } | undefined;
  drawn: Drawn;
}) {
  const { t } = useTranslation("extensions");
  const nodes: ReactNode[] = [];
  if (trigger !== undefined) {
    nodes.push(
      <Node
        key="start"
        start
        icon={trigger.kind === "event" ? Zap : Clock}
        tone={PLACE_COLOR.amber.text}
        title={trigger.text}
        caption={t(trigger.kind === "event" ? "bringsTab.startsOn" : "bringsTab.startsAt")}
      />,
    );
  }
  drawn.forEach((each, index) => {
    const key = `${index}`;
    if (each.kind === "step") {
      nodes.push(
        <Node
          key={key}
          icon={Workflow}
          tone={PLACE_COLOR.violet.text}
          title={each.label}
          caption={t("bringsTab.step")}
        />,
      );
    } else if (each.kind === "sleep") {
      nodes.push(
        <Node
          key={key}
          icon={Clock}
          tone={PLACE_COLOR.violet.text}
          title={t("bringsTab.wait", { duration: each.duration })}
          caption={t("bringsTab.pause")}
        />,
      );
    } else if (each.kind === "wait") {
      nodes.push(
        <Node
          key={key}
          icon={Zap}
          tone={PLACE_COLOR.violet.text}
          title={each.event}
          caption={t("bringsTab.waits")}
        />,
      );
    } else {
      nodes.push(
        <Node
          key={key}
          icon={Send}
          tone={PLACE_COLOR.violet.text}
          title={each.event}
          caption={t("bringsTab.sends")}
        />,
      );
    }
  });
  if (nodes.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("bringsTab.noSteps")}</p>;
  }
  return (
    <ol
      aria-label={t("bringsTab.steps", { count: drawn.length })}
      className="flex items-center gap-0 overflow-x-auto rounded-md border bg-background p-3"
    >
      {nodes.map((node, index) => (
        <li key={index} className="flex items-center">
          {index > 0 && <span aria-hidden className="h-px w-6 shrink-0 bg-border" />}
          {node}
        </li>
      ))}
    </ol>
  );
}
