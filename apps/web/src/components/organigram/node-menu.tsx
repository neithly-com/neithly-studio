import { ContextMenu } from "@base-ui/react/context-menu";
import type { OutlineNode } from "@repo/element-index";
import { Code, PanelRightOpen, PencilLine, Trash2 } from "lucide-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { describe, findChosen, renamable } from "#src/components/organigram/outline-words";
import { menuItem } from "#src/components/ui/menu";
import { Separator } from "#src/components/ui/separator";
import { cn } from "#src/lib/utils";

// The menu of a right click on a part of the pile or the organigramme (#473): what its drawer
// does, without opening it first. Renaming and deleting go through the drawer, opened on its name
// or on its question: deleting asks first, as everywhere (docs/dev/interface.md).

/** What the drawer of a part is opened for: its name, focused, or the question of its deletion. */
export type OpenFor = "rename" | "delete";

const ITEM = cn(
  menuItem,
  "data-disabled:opacity-50 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
);

function Item({
  icon,
  children,
  danger = false,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <ContextMenu.Item
      className={cn(
        ITEM,
        danger && "text-destructive data-highlighted:text-destructive [&>svg]:text-destructive",
      )}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span className="flex-1">{children}</span>
    </ContextMenu.Item>
  );
}

/**
 * Wraps the pile or the organigramme: a right click, or the menu key, on a part opens its menu;
 * elsewhere, nothing opens. A part's button says which part it is in `data-node`, its `nodeId`.
 */
export function NodeMenu({
  outline,
  children,
  writes,
  locked,
  isUndo,
  onOpen,
  onShowCode,
}: {
  outline: OutlineNode[];
  /** The view, a single element: it takes the right click. */
  children: ReactElement;
  /** Whether the file is written from the views: else the menu only opens and shows. */
  writes: boolean;
  /** A merge on its way: what writes is disabled. */
  locked: boolean;
  /** Whether a part is the step that undoes another: it is not deleted from its drawer. */
  isUndo: (node: OutlineNode) => boolean;
  /** Opens the drawer of a part, for its name or its deletion when said. */
  onOpen: (node: OutlineNode, openFor?: OpenFor) => void;
  onShowCode: (line: number) => void;
}) {
  const { t } = useTranslation("parts");
  const [node, setNode] = useState<OutlineNode>();
  // Closed, the focus stays where an item put it: in the drawer, on its name or its question.
  const intoDrawer = useRef(false);
  const name = node && describe(node).title;
  // A step written as a method is read in its method, as its drawer shows it (ADR 0023).
  const place = node && (node.kind === "step" && node.method ? node.method : node.at);
  return (
    <ContextMenu.Root
      onOpenChange={(open, details) => {
        if (!open) return;
        const target = details.event.target;
        const button =
          target instanceof Element ? target.closest<HTMLElement>("[data-node]") : null;
        const id = button?.dataset.node;
        const found =
          id === undefined ? undefined : findChosen(outline, { id, kind: "step", path: [] }, false);
        if (!found) {
          details.cancel();
          return;
        }
        intoDrawer.current = false;
        setNode(found);
      }}
    >
      <ContextMenu.Trigger render={children} />
      <ContextMenu.Portal>
        <ContextMenu.Positioner collisionPadding={8} className="z-50">
          <ContextMenu.Popup
            aria-label={name === undefined ? undefined : t("nodeMenu.label", { name })}
            className="max-w-[calc(100vw-1rem)] min-w-48 origin-(--transform-origin) motion-popup rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-xl outline-none"
            finalFocus={() => !intoDrawer.current}
          >
            {node && (
              <>
                <Item icon={<PanelRightOpen aria-hidden />} onClick={() => onOpen(node)}>
                  {t("nodeMenu.open")}
                </Item>
                {writes && renamable(node) && (
                  <Item
                    icon={<PencilLine aria-hidden />}
                    disabled={locked}
                    onClick={() => {
                      intoDrawer.current = true;
                      onOpen(node, "rename");
                    }}
                  >
                    {t("nodeMenu.rename")}
                  </Item>
                )}
                {place && (
                  <Item icon={<Code aria-hidden />} onClick={() => onShowCode(place.line)}>
                    {t("nodeMenu.showCode")}
                  </Item>
                )}
                {writes && !isUndo(node) && (
                  <>
                    <Separator className="my-1" />
                    <Item
                      icon={<Trash2 aria-hidden />}
                      danger
                      disabled={locked}
                      onClick={() => {
                        intoDrawer.current = true;
                        onOpen(node, "delete");
                      }}
                    >
                      {t("nodeMenu.delete")}
                    </Item>
                  </>
                )}
              </>
            )}
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
