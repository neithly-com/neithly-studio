import { ContextMenu } from "@base-ui/react/context-menu";
import type { OutlineNode } from "@repo/element-index";
import {
  ChevronRight,
  Code,
  Group,
  Layers,
  LogOut,
  PanelRightOpen,
  PencilLine,
  Shield,
  SquareArrowRightEnter,
  Trash2,
} from "lucide-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Moves } from "#src/components/organigram/moving/use-chosen-parts";
import { describe, findChosen, renamable } from "#src/components/organigram/outline-words";
import { menuItem } from "#src/components/ui/menu";
import { Separator } from "#src/components/ui/separator";
import { cn } from "#src/lib/utils";

// The menu of a right click on a part of the pile or the organigramme (#473): what its drawer
// does, without opening it first. Renaming and deleting go through the drawer, opened on its name
// or on its question: deleting asks first, as everywhere (docs/dev/interface.md). It also puts parts
// in a new block, takes one out of its block, or takes a block off (#1106).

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

const POPUP =
  "max-w-[calc(100vw-1rem)] min-w-48 origin-(--transform-origin) motion-popup rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-xl outline-none";

/** « Mettre dans un bloc » and the blocks it offers. */
function WrapIn({
  parts,
  locked,
  onWrap,
}: {
  parts: OutlineNode[];
  locked: boolean;
  onWrap: Moves["wrap"];
}) {
  const { t } = useTranslation("parts");
  return (
    <ContextMenu.SubmenuRoot>
      <ContextMenu.SubmenuTrigger
        disabled={locked}
        className={cn(ITEM, "data-popup-open:bg-accent")}
      >
        <SquareArrowRightEnter aria-hidden />
        <span className="flex-1">{t("nodeMenu.wrap")}</span>
        <ChevronRight aria-hidden />
      </ContextMenu.SubmenuTrigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner collisionPadding={8} sideOffset={4} className="z-50">
          <ContextMenu.Popup className={cn(POPUP, "min-w-40")}>
            <Item icon={<Layers aria-hidden />} onClick={() => onWrap(parts, "transaction")}>
              {t("kinds.transaction")}
            </Item>
            <Item icon={<Shield aria-hidden />} onClick={() => onWrap(parts, "try")}>
              {t("kinds.try")}
            </Item>
            <Item icon={<Group aria-hidden />} onClick={() => onWrap(parts, "group")}>
              {t("kinds.group")}
            </Item>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.SubmenuRoot>
  );
}

/** The blocks that go and leave what they hold: the others also decide whether, or how often. */
const comesOff = (node: OutlineNode) =>
  node.kind === "transaction" || node.kind === "group" || node.kind === "try";

/**
 * Wraps the pile or the organigramme: a right click, or the menu key, on a part opens its menu;
 * elsewhere, nothing opens. A part's button says which part it is in `data-node`, its `nodeId`.
 */
export function NodeMenu({
  outline,
  children,
  writes,
  locked,
  moves,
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
  /** What moves the parts, and those chosen together: the menu of one of them acts on them all. */
  moves: Moves;
  /** Whether a part is the step that undoes another: it is not deleted from its drawer. */
  isUndo: (node: OutlineNode) => boolean;
  /** Opens the drawer of a part, for its name or its deletion when said. */
  onOpen: (node: OutlineNode, openFor?: OpenFor) => void;
  onShowCode: (line: number) => void;
}) {
  const { t } = useTranslation("parts");
  // By its id: the file may change while the menu is open, and what it does is written in the text
  // as it is then. A part that goes closes it.
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<string>();
  const node =
    id === undefined ? undefined : findChosen(outline, { id, kind: "step", path: [] }, false);
  // Closed, the focus stays where an item put it: in the drawer, on its name or its question.
  const intoDrawer = useRef(false);
  if (open && !node) setOpen(false);
  const name = node && describe(node).title;
  const parts = node ? moves.with(node) : [];
  const several = writes && parts.length > 1;
  const spot = node && writes ? moves.spotOf(node) : undefined;
  const block = spot?.block;
  // A step written as a method is read in its method, as its drawer shows it (ADR 0023).
  const place = node && (node.kind === "step" && node.method ? node.method : node.at);
  return (
    <ContextMenu.Root
      open={open}
      onOpenChange={(opens, details) => {
        if (!opens) {
          setOpen(false);
          return;
        }
        const target = details.event.target;
        const button =
          target instanceof Element ? target.closest<HTMLElement>("[data-node]") : null;
        const pressed = button?.dataset.node;
        const found =
          pressed === undefined
            ? undefined
            : findChosen(outline, { id: pressed, kind: "step", path: [] }, false);
        if (!found) {
          details.cancel();
          return;
        }
        intoDrawer.current = false;
        // On another part, the menu is of that one alone.
        if (moves.with(found).length < 2) moves.clear();
        setId(pressed);
        setOpen(true);
      }}
    >
      <ContextMenu.Trigger render={children} />
      <ContextMenu.Portal>
        <ContextMenu.Positioner collisionPadding={8} className="z-50">
          <ContextMenu.Popup
            aria-label={
              name === undefined
                ? undefined
                : several
                  ? t("nodeMenu.labelSeveral", { count: parts.length })
                  : t("nodeMenu.label", { name })
            }
            className={POPUP}
            finalFocus={() => !intoDrawer.current}
          >
            {several && <WrapIn parts={parts} locked={locked} onWrap={moves.wrap} />}
            {node && !several && (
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
                {spot && (
                  <>
                    <Separator className="my-1" />
                    <WrapIn parts={[node]} locked={locked} onWrap={moves.wrap} />
                    {block && (
                      <Item
                        icon={<LogOut aria-hidden />}
                        disabled={locked}
                        onClick={() => moves.move([node], { after: block.at.from })}
                      >
                        {/* Named by its key; a Si, a Selon or a Pour chaque has only its code. */}
                        {"key" in block
                          ? t("nodeMenu.takeOut", { name: block.key })
                          : t("nodeMenu.takeOutOfBlock")}
                      </Item>
                    )}
                    {comesOff(node) && (
                      <Item
                        icon={<LogOut aria-hidden />}
                        disabled={locked}
                        onClick={() => moves.unwrap(node)}
                      >
                        {t("nodeMenu.unwrap")}
                      </Item>
                    )}
                  </>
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
