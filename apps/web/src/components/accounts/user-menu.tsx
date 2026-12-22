import { Menu } from "@base-ui/react/menu";
import { Link } from "@tanstack/react-router";
import { ChevronUp } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { useReadSession } from "#src/api/generated/api";
import { Avatar } from "#src/components/accounts/avatar";
import { useSignOut } from "#src/components/accounts/use-sign-out";
import { RAIL_ITEM, ROW } from "#src/components/sidebar-place";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { accountLink, settingsLink } from "#src/lib/links";
import { KEYMAP, keyLabel } from "#src/lib/ui/keymap";
import { cn } from "#src/lib/utils";

/**
 * The person signed in, at the bottom of the sidebar: their account, the preferences, the
 * shortcuts and signing out, in one menu, so that the sidebar of a short screen keeps its height
 * for the pages of the project. Nothing while the tool has no account.
 */
export function UserMenu({
  rail,
  onOpenShortcuts,
}: {
  rail: boolean;
  /** `returnTo` gets the focus back when the sheet of shortcuts closes. */
  onOpenShortcuts: (returnTo?: HTMLElement | null) => void;
}) {
  const { t } = useTranslation(["shell", "common", "accounts"]);
  const account = useReadSession().data?.account;
  const { signOut, sending } = useSignOut();
  const trigger = useRef<HTMLButtonElement>(null);
  // The sheet of shortcuts takes the focus: the menu, closing, must not take it back.
  const toShortcuts = useRef(false);
  if (!account) return null;
  return (
    <MenuRoot>
      <Tooltip content={rail ? account.name : undefined}>
        <Menu.Trigger
          ref={trigger}
          className={cn(
            ROW,
            "data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground",
            rail ? RAIL_ITEM : "w-full px-2 py-1",
          )}
        >
          <Avatar name={account.name} url={account.avatarUrl} size="sm" />
          {rail ? (
            <span className="sr-only">{account.name}</span>
          ) : (
            <>
              <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
                <span className="truncate text-sidebar-foreground">{account.name}</span>
                <span className="truncate text-xs">{t(`accounts:roles.${account.role}`)}</span>
              </span>
              <ChevronUp aria-hidden />
            </>
          )}
        </Menu.Trigger>
      </Tooltip>
      <MenuPopup
        className="min-w-(--anchor-width)"
        finalFocus={() => {
          const leaves = toShortcuts.current;
          toShortcuts.current = false;
          return !leaves;
        }}
      >
        <Menu.Item className={menuItem} render={<Link {...accountLink()} />}>
          {t("common:nav.account")}
        </Menu.Item>
        <Menu.Item className={menuItem} render={<Link {...settingsLink()} />}>
          {t("common:nav.preferences")}
        </Menu.Item>
        {/* A touch screen has no keyboard to learn. */}
        <Menu.Item
          className={cn(menuItem, "pointer-coarse:hidden")}
          aria-keyshortcuts={KEYMAP.shortcuts.keys}
          onClick={() => {
            toShortcuts.current = true;
            onOpenShortcuts(trigger.current);
          }}
        >
          <span className="flex-1">{t("shell:shortcuts.title")}</span>
          <span aria-hidden className="pl-4 text-xs text-muted-foreground">
            {keyLabel(KEYMAP.shortcuts.keys)}
          </span>
        </Menu.Item>
        <Menu.Item className={menuItem} disabled={sending} onClick={() => void signOut()}>
          {t("shell:account.signOutShort")}
        </Menu.Item>
      </MenuPopup>
    </MenuRoot>
  );
}
