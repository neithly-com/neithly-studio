import { Menu } from "@base-ui/react/menu";
import { ArrowRight, Copy, Ellipsis, ExternalLink, Filter } from "lucide-react";
import { type MouseEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import type { AdminRunsRunsItem } from "#src/api/generated/api.schemas";
import { ACTION_ICONS, actionable, type OperatorActions } from "#src/components/run/run-actions";
import { CutText } from "#src/components/ui/cut-text";
import { IconButton } from "#src/components/ui/icon-button";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { ACTIONS, actionsOf } from "#src/lib/runs/run-actions";
import { copyAndAnnounce } from "#src/lib/ui/clipboard";
import { cn } from "#src/lib/utils";

// One menu for every run of a list: each row holds only its button, which opens the menu with its
// run. What the menu needs of a run (its link) is worked out as it opens, not for each row at each
// read. Its popup is not a child of a row: no key or click in it reaches the row.

export type RowMenuHandle = Menu.Handle<AdminRunsRunsItem>;

/** The menu of a list, for its buttons and its popup. */
export function useRowMenu(): RowMenuHandle {
  const [handle] = useState(() => Menu.createHandle<AdminRunsRunsItem>());
  return handle;
}

/**
 * A right-click on a row opens the menu of its « ⋯ », where that button is, as a click on it would:
 * the same menu, whether it is asked for from the row or from its button.
 */
export function openRowMenu(event: MouseEvent<HTMLElement>) {
  const trigger = event.currentTarget.querySelector<HTMLElement>("[data-row-menu]");
  if (!trigger) {
    return;
  }
  event.preventDefault();
  // Base UI drops the click that follows a press on the trigger. A press held with a mouse sends
  // none (the backdrop is under the pointer at the release), so it would drop this one: a key
  // makes it forget the press. Shift does nothing else. Remove once @base-ui/react forgets it.
  trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
  trigger.click();
}

/** The « ⋯ » of a run: faint until its row is pointed at, or it has the focus, or it is open. */
export function RowMenuTrigger({
  menu,
  run,
  tabIndex,
  size = "icon-xs",
  className,
}: {
  menu: RowMenuHandle;
  run: AdminRunsRunsItem;
  tabIndex?: number;
  size?: "icon-xs" | "icon-sm";
  className?: string;
}) {
  const { t } = useTranslation("runs");
  return (
    <Menu.Trigger
      handle={menu}
      payload={run}
      data-row-menu=""
      render={
        <IconButton
          size={size}
          label={t("rowMenu.label", { id: run.id })}
          title={t("rowMenu.hint")}
          tabIndex={tabIndex}
        />
      }
      // Lit with its row at once, as the row is (no fade trails behind a pointer that sweeps the
      // list); its own hover colour still fades, as on any button.
      className={cn(
        "opacity-60 transition-[color,background-color,border-color] group-hover/row:opacity-100 hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100",
        className,
      )}
    >
      <Ellipsis aria-hidden />
    </Menu.Trigger>
  );
}

export function RowMenu({
  menu,
  linkOf,
  onOpen,
  onFilterWorkflow,
  operator,
}: {
  menu: RowMenuHandle;
  linkOf: (id: string) => string;
  onOpen: (id: string) => void;
  onFilterWorkflow: (workflow: string) => void;
  /** The actions on the runs of the environment (ADR 0028), offered by the status of each. */
  operator?: OperatorActions;
}) {
  const { t } = useTranslation("runs");
  const item = cn(menuItem, "[&_svg]:size-4 [&_svg]:text-muted-foreground");
  return (
    <MenuRoot handle={menu}>
      {({ payload: run }) => {
        if (!run) {
          return null;
        }
        const link = linkOf(run.id);
        const actions = operator && actionable(operator, run.workflow) ? actionsOf(run.status) : [];
        // Within the room the screen leaves: a phone held sideways has less than its height.
        return (
          <MenuPopup
            align="end"
            sideOffset={4}
            className="max-h-(--available-height) min-w-56 overflow-y-auto overscroll-contain"
          >
            <Menu.Item className={item} onClick={() => onOpen(run.id)}>
              <ArrowRight aria-hidden /> {t("rowMenu.open")}
            </Menu.Item>
            <Menu.LinkItem className={item} href={link} target="_blank" rel="noopener">
              <ExternalLink aria-hidden /> {t("rowMenu.openInTab")}
            </Menu.LinkItem>
            <Menu.Item
              className={item}
              onClick={() => void copyAndAnnounce(run.id, t("rowMenu.idCopied"))}
            >
              <Copy aria-hidden /> {t("rowMenu.copyId")}
            </Menu.Item>
            <Menu.Item
              className={item}
              onClick={() =>
                void copyAndAnnounce(new URL(link, location.href).href, t("rowMenu.linkCopied"))
              }
            >
              <Copy aria-hidden /> {t("rowMenu.copyLink")}
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item className={item} onClick={() => onFilterWorkflow(run.workflow)}>
              <Filter aria-hidden />
              <CutText
                title={t("rowMenu.only", { workflow: run.workflow })}
                className="min-w-0 truncate"
              >
                {t("rowMenu.only", { workflow: run.workflow })}
              </CutText>
            </Menu.Item>
            {actions.length > 0 && <Menu.Separator className="my-1 h-px bg-border" />}
            {actions.map((action) => {
              const Icon = ACTION_ICONS[action];
              return (
                <Menu.Item
                  key={action}
                  className={cn(item, ACTIONS[action].destructive && "text-destructive")}
                  disabled={operator?.busy}
                  onClick={() => operator?.start(action, { workflow: run.workflow, runId: run.id })}
                >
                  <Icon aria-hidden /> {ACTIONS[action].label}
                </Menu.Item>
              );
            })}
          </MenuPopup>
        );
      }}
    </MenuRoot>
  );
}
