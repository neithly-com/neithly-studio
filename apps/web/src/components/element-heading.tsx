import {
  type IndexedElement,
  type IndexedWorkflow,
  CONTROLLER_FILE,
  kindOfPath,
  readFile,
  resolveWorkflow,
} from "@repo/element-index";
import { Zap } from "lucide-react";
import { type ReactElement, useDeferredValue, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { Tag } from "#src/components/ui/tag";
import { Tooltip } from "#src/components/ui/tooltip";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { cn } from "#src/lib/utils";

/** The kind of an element, as the editor names it. */
export const KIND_WORDS = wordsOf<IndexedElement["kind"]>(
  ["workflow", "extension-workflow", "function", "event", "table", "node"],
  (kind) => i18n.t(`workflows:kinds.${kind}`),
);

/**
 * What an element file declares, read again from the text it shows, drafts and typing included
 * (ADR 0020): undefined for any other file. The reading waits for the typing to pause: `text` is
 * the text it read, which the places it gives are in.
 */
export function useElementFile(path: string, text: string | null | undefined) {
  const deferred = useDeferredValue(text);
  return useMemo(() => {
    const kind = kindOfPath(path);
    // A controller reads for the flows of its routes (#510).
    if (
      deferred === null ||
      deferred === undefined ||
      (kind === undefined && !CONTROLLER_FILE.test(path)) ||
      kind === "module"
    ) {
      return undefined;
    }
    return { ...readFile(path, deferred), text: deferred };
  }, [path, deferred]);
}

/**
 * An element read in the browser, with what only the index of the branch knows: the name of the
 * event its trigger imports (`orderCreatedEvent.name` in another file), and in its outline the
 * events given by their definition, and the slugs of the functions it calls and the parameters
 * of their steps (ADR 0023).
 */
export function withKnownTrigger<T extends IndexedElement>(
  element: T,
  index:
    | {
        elements: {
          path: string;
          kind: string;
          declaredAs?: string;
          name?: string;
          slug?: string;
          trigger?: { type: string; event?: string };
          steps?: { method: string; parameters?: { name: string; type?: string }[] }[];
        }[];
      }
    | undefined,
): T {
  if (element.kind !== "workflow") return element;
  const read = element as IndexedWorkflow;
  const workflow = index ? resolveWorkflow(read, index.elements) : read;
  if (workflow.trigger.type !== "event" || workflow.trigger.event !== undefined) {
    return workflow as T;
  }
  const known = index?.elements.find(
    (candidate) =>
      candidate.path === element.path &&
      candidate.kind === "workflow" &&
      candidate.declaredAs === element.declaredAs,
  );
  const event = known?.trigger?.type === "event" ? known.trigger.event : undefined;
  return (
    event === undefined ? workflow : { ...workflow, trigger: { ...workflow.trigger, event } }
  ) as T;
}

/** A trigger as the reader and the API both give it. */
type Trigger =
  | { type: "http"; method?: string; path?: string }
  | { type: "event"; event?: string }
  | { type: "manual" }
  | { type: "cron" }
  | { type: "unknown"; kind?: string };

/**
 * How a workflow starts: `order.created`, `POST /orders`, by hand. Whole, unless it `shrinks`
 * with the names beside it when the row is short: cut then, whole on hover, down to three letters
 * (and its icon), under which it goes out of sight, all of it. Never a letter that would read as
 * its name, nor a sliver of a chip.
 */
export function TriggerChip({
  element,
  shrinks = false,
}: {
  element: { kind: string; trigger?: Trigger };
  shrinks?: boolean;
}) {
  const { t } = useTranslation("workflows");
  const { trigger } = element;
  if (element.kind !== "workflow" || trigger === undefined) return null;
  // Its floor: three letters, its padding and its border (and its icon and the gap after it).
  const floor = (icon: boolean) =>
    shrinks &&
    (icon
      ? "flex-[1_1_calc(3ch+0.75rem+0.25rem+14px)] min-w-[calc(3ch+0.75rem+0.25rem+14px)]"
      : "flex-[1_1_calc(3ch+14px)] min-w-[calc(3ch+14px)]");
  // Below its floor, its flex basis, the chip goes whole to a second line, out of sight.
  const chip = (text: string, said: string, icon?: typeof Zap) => (
    <Chip said={said} shrinks={shrinks}>
      <Tag
        mono
        noTitle
        icon={icon}
        className={cn(!shrinks && "shrink-0", floor(icon !== undefined))}
      >
        {text}
      </Tag>
    </Chip>
  );
  if (trigger.type === "event") {
    return trigger.event === undefined
      ? null
      : chip(trigger.event, t("trigger.event", { event: trigger.event }), Zap);
  }
  if (trigger.type === "http") {
    const route = [trigger.method, trigger.path].filter(Boolean).join(" ");
    return chip(route || "HTTP", route ? t("trigger.route", { route }) : t("trigger.http"));
  }
  if (trigger.type === "cron") return chip(t("trigger.cronShort"), t("trigger.cron"));
  return trigger.type === "manual" ? chip(t("trigger.manualShort"), t("trigger.manual")) : null;
}

/**
 * The room of a trigger chip: the sentence that says it on hover, and, when it `shrinks`, a box
 * of one line that hides the chip whole when it goes to a second.
 */
function Chip({
  said,
  shrinks,
  children,
}: {
  said: string;
  shrinks: boolean;
  children: ReactElement<Record<string, unknown>>;
}) {
  const chip = <Tooltip content={said}>{children}</Tooltip>;
  return shrinks ? (
    <span className="flex h-[calc(1.25rem+2px)] min-w-0 flex-wrap content-start overflow-hidden">
      {/* As high as the line: alone on it, it keeps the second out of sight. */}
      <span aria-hidden className="h-full" />
      {chip}
    </span>
  ) : (
    chip
  );
}

/**
 * In the header of an element file, for a workflow, how it starts. Its kind, its identity and its
 * name are not repeated there: the name of the file and the views under it already say them.
 */
export function ElementHeading({ element }: { element: IndexedElement }) {
  return (
    // Centred on the line, not set on its baseline: the chip hides its second line by overflow, and
    // a box that clips has no text baseline of its own, so it sat five pixels over the name (R34).
    <span
      className="-my-px flex min-w-0 items-center gap-2 self-center"
      data-element={element.kind}
    >
      <TriggerChip element={element} shrinks />
    </span>
  );
}
