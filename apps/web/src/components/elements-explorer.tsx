import { type LucideIcon, SquareFunction, Table, Workflow, Zap } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ElementIndex } from "#src/api/generated/api.schemas";
import { ExtensionTag, extensionOfPath } from "#src/components/extensions/extension-tag";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { CutText } from "#src/components/ui/cut-text";
import { useDrawerWidth } from "#src/components/ui/drawer-edge";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

type Element = ElementIndex["elements"][number];

const ORDER = ["workflow", "function", "event", "table"] as const;

/** The same icons as the « new » menu of the explorer, so a kind looks the same everywhere. */
const KIND_ICONS: Record<(typeof ORDER)[number], LucideIcon> = {
  workflow: Workflow,
  function: SquareFunction,
  event: Zap,
  table: Table,
};

const HEIGHT_DEFAULT = 192;
const HEIGHT_MIN = 64;
/** How far an arrow key moves the edge. */
const HEIGHT_STEP = 16;

/** What a row says: the name the code gives, else its identifier, else its file. */
const nameOf = (element: Element) =>
  ("name" in element && element.name) ||
  ("slug" in element && element.slug) ||
  element.path.slice(element.path.lastIndexOf("/") + 1);

/**
 * A second explorer under the files (#495): the workflows, functions, events and tables of the
 * branch, drafts included, grouped by kind. Each row opens the file that declares it. Its height
 * is the one the viewer gives it by dragging its top edge, kept in this browser (the native
 * `resize` grip was too small to find, and was forgotten at each visit).
 */
export function ElementsExplorer({
  projectId,
  branch,
  selected,
  onOpen,
}: {
  projectId: string;
  branch: string;
  /** The file open. */
  selected: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const index = useIndexWithDrafts(projectId, branch);
  const elements = index.data?.elements;
  const size = useDrawerWidth("elements-height");
  const height = size.width ?? HEIGHT_DEFAULT;
  const body = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; height: number; moved: boolean }>(undefined);
  const [active, setActive] = useState(false);
  // At most 60% of the screen, as before: the files keep room.
  const clamp = (value: number) =>
    Math.min(Math.max(value, HEIGHT_MIN), Math.round(window.innerHeight * 0.6));
  // Dragging up grows it: its edge is on top.
  const at = (clientY: number) => start.current!.height + (start.current!.y - clientY);
  return (
    <details open className="group/elements relative border-t">
      <Tooltip content={t("common:drawer.resizeHeight")}>
        <span
          role="separator"
          aria-orientation="horizontal"
          aria-label={t("workspace.elementsHeight")}
          aria-valuenow={Math.round(height)}
          aria-valuemin={HEIGHT_MIN}
          tabIndex={0}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            start.current = {
              y: event.clientY,
              height: body.current?.getBoundingClientRect().height ?? height,
              moved: false,
            };
            setActive(true);
          }}
          onPointerMove={(event) => {
            if (!start.current) return;
            start.current.moved = true;
            size.drag(clamp(at(event.clientY)));
          }}
          onPointerUp={(event) => {
            if (!start.current) return;
            if (start.current.moved) size.save(clamp(at(event.clientY)));
            start.current = undefined;
            setActive(false);
          }}
          onPointerCancel={() => {
            start.current = undefined;
            setActive(false);
            size.drag(undefined);
          }}
          onDoubleClick={() => size.save(undefined)}
          onKeyDown={(event) => {
            const by =
              event.key === "ArrowUp"
                ? HEIGHT_STEP
                : event.key === "ArrowDown"
                  ? -HEIGHT_STEP
                  : undefined;
            if (by === undefined) return;
            event.preventDefault();
            size.save(clamp(height + by));
          }}
          className={cn(
            "absolute inset-x-0 top-0 z-30 h-3 -translate-y-1/2 cursor-row-resize touch-none outline-none pointer-coarse:pointer-events-none",
            "after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2 after:bg-primary/60 after:opacity-0 after:transition-opacity after:duration-fast",
            "hover:after:opacity-100 focus-visible:bg-primary/15 focus-visible:after:bg-primary focus-visible:after:opacity-100",
            active && "after:bg-primary after:opacity-100",
          )}
        />
      </Tooltip>
      <summary className="cursor-pointer list-none px-3 py-1.5 text-xs font-medium text-muted-foreground uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {t("elements.title")}
      </summary>
      <div ref={body} style={{ height }} className="max-h-[60vh] min-h-16 overflow-auto px-1 pb-2">
        {elements === undefined ? (
          <p className="px-2 text-xs text-muted-foreground">{t("elements.reading")}</p>
        ) : elements.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">{t("elements.none")}</p>
        ) : (
          ORDER.map((kind) => {
            const ofKind = elements
              .filter((element) => element.kind === kind)
              .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
            const Icon = KIND_ICONS[kind];
            return (
              ofKind.length > 0 && (
                <section key={kind} aria-label={t(`elements.kinds.${kind}`)}>
                  <h3 className="flex items-center gap-1.5 px-2 pt-2 pb-0.5 text-xs font-medium text-muted-foreground">
                    <Icon aria-hidden className="size-3.5 shrink-0" />
                    {t(`elements.kinds.${kind}`)}
                    <span className="font-normal">· {ofKind.length}</span>
                  </h3>
                  <ul>
                    {ofKind.map((element) => (
                      <li key={`${element.path}:${element.at.from}`}>
                        <CutText
                          as="button"
                          title={element.path}
                          type="button"
                          aria-current={element.path === selected || undefined}
                          onClick={() => onOpen(element.path)}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent"
                        >
                          <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate">{nameOf(element)}</span>
                          {extensionOfPath(element.path) !== undefined && (
                            <ExtensionTag id={extensionOfPath(element.path)!} />
                          )}
                        </CutText>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            );
          })
        )}
      </div>
    </details>
  );
}
