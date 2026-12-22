import { Drawer } from "@base-ui/react/drawer";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  Keyboard,
  PanelLeftClose,
  PanelLeftOpen,
  Puzzle,
  Search,
  Settings,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useReadSession } from "#src/api/generated/api";
import { Avatar } from "#src/components/accounts/avatar";
import { SignOutButton } from "#src/components/accounts/sign-out-button";
import { guideLink } from "#src/components/guide/guide";
import {
  PlaceLink,
  RAIL_ITEM,
  ROW,
  SidebarPlace,
  useSidebarPlace,
} from "#src/components/sidebar-place";
import { NewerVersionLink } from "#src/components/tool-version/newer-version-link";
import { IconButton } from "#src/components/ui/icon-button";
import { Kbd } from "#src/components/ui/kbd";
import { Tooltip } from "#src/components/ui/tooltip";
import { accountLink, extensionsLink, peopleLink, settingsLink } from "#src/lib/links";
import {
  closeNavigation,
  closeNavigationThen,
  navigation,
  navigationClosed,
  navigationFinalFocus,
  navigationOpened,
  navigationTrigger,
} from "#src/lib/navigation";
import { setPreferences, usePreference } from "#src/lib/preferences";
import { ariaKeyShortcuts, keyLabel, KEYMAP } from "#src/lib/ui/keymap";
import { useWide } from "#src/lib/ui/media";
import { cn } from "#src/lib/utils";

/** What opens the dialogs of the shell, from the sidebar or the drawer. */
export interface Opens {
  /** What gets the focus back when the dialog closes: what had it by default. */
  onOpenPalette: (returnTo?: HTMLElement | null) => void;
  onOpenShortcuts: (returnTo?: HTMLElement | null) => void;
}

/**
 * The projects and their environments, each with whether it answers and its failures of the last
 * 24 hours, from `lg`: beside the page, open, or folded to an icon rail as the viewer keeps it.
 * Below, the same in a drawer (`NavigationDrawer`). Mounted only from `lg`: hidden, it would still
 * check every environment every 10 s.
 */
export function AppSidebar(opens: Opens) {
  const { t } = useTranslation("shell");
  const rail = usePreference((preferences) => preferences.sidebar) !== "open";
  return (
    <nav
      aria-label={t("nav.label")}
      className={cn(
        "sticky top-0 flex h-dvh shrink-0 flex-col border-r bg-sidebar text-sm text-sidebar-foreground",
        // 44 px targets in the rail of a touch screen, with its padding.
        rail ? "w-12 items-center pointer-coarse:w-15" : "w-60",
      )}
    >
      <SidebarContent rail={rail} {...opens} />
    </nav>
  );
}

/**
 * The navigation below `lg`: a drawer from the left, modal, closed by a swipe to the left, Escape,
 * a tap outside, or a link. No swipe from the edge opens it: that is the back gesture of a phone.
 */
export function NavigationDrawer({ onOpenPalette, onOpenShortcuts }: Opens) {
  const { t } = useTranslation("shell");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const shown = useRouterState({ select: (state) => state.resolvedLocation?.pathname });
  const wide = useWide();
  // A page shown that no link of it opened (back, a key), or a tablet turned to the width of the
  // sidebar: the drawer goes, the focus on the heading (its button is gone, or hidden).
  useEffect(() => {
    closeNavigation("heading");
  }, [shown, wide]);

  // Closed from the keyboard (Escape, Ctrl B, Enter on a link), it goes at once: Base UI keeps the
  // focus in a closing popup, and a key typed during its slide would land in it.
  const input = useRef<"pointer" | "keyboard">("pointer");
  const [instant, setInstant] = useState(false);
  const mark = instant ? "" : undefined;

  // A link followed in the app closes it at once, rather than once the page is shown: the page
  // may take a moment to load. To the page it is on, nothing happens but that.
  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    // The router takes the click of a plain link; with Ctrl or in a new tab, the browser does.
    if (link && event.defaultPrevented) {
      closeNavigation(new URL(link.href).pathname === pathname ? "button" : "heading");
    }
  };

  return (
    <Drawer.Root
      handle={navigation}
      swipeDirection="left"
      onOpenChange={(open, details) => {
        if (open) {
          navigationOpened();
          setInstant(false);
          return;
        }
        setInstant(
          details.reason === "escape-key" ||
            (details.reason !== "swipe" &&
              details.reason !== "outside-press" &&
              input.current === "keyboard"),
        );
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          navigationClosed();
        }
      }}
    >
      <Drawer.Portal>
        {/* It follows the finger: lighter as the drawer is swiped away. */}
        <Drawer.Backdrop
          data-instant={mark}
          className="fixed inset-0 z-50 bg-black/50 motion-backdrop opacity-[calc(1-var(--drawer-swipe-progress,0))] data-swiping:transition-none"
        />
        <Drawer.Viewport className="fixed inset-0 z-50 flex">
          <Drawer.Popup
            // Base UI makes the page behind it inert; this says so to a screen reader too.
            aria-modal="true"
            data-instant={mark}
            finalFocus={navigationFinalFocus}
            onPointerDown={() => (input.current = "pointer")}
            onKeyDown={() => (input.current = "keyboard")}
            className="flex h-dvh w-[min(18rem,calc(100vw-3.5rem))] motion-drawer-left flex-col border-r bg-sidebar pt-(--safe-top) pb-(--safe-bottom) pl-(--safe-left) text-sm text-sidebar-foreground shadow-2xl outline-none"
          >
            <Drawer.Title className="sr-only">{t("nav.label")}</Drawer.Title>
            {/* Its content: a mouse selects and clicks there; a finger still swipes it away. */}
            <Drawer.Content className="flex min-h-0 flex-1 flex-col" onClick={onClick}>
              <nav aria-label={t("nav.label")} className="flex min-h-0 flex-1 flex-col">
                <SidebarContent
                  rail={false}
                  inDrawer
                  // A dialog opened from it opens once it is gone, and gives the focus back to its
                  // button.
                  onOpenPalette={() =>
                    closeNavigationThen(() => onOpenPalette(navigationTrigger()))
                  }
                  onOpenShortcuts={() =>
                    closeNavigationThen(() => onOpenShortcuts(navigationTrigger()))
                  }
                />
              </nav>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/**
 * What the sidebar and the drawer show, in three parts: the brand and the search on top, the
 * project, its environment and its applications in the middle (which scroll alone when they are
 * many), the settings at the bottom.
 */
function SidebarContent({
  rail,
  inDrawer = false,
  onOpenPalette,
  onOpenShortcuts,
}: Opens & { rail: boolean; inDrawer?: boolean }) {
  const { t } = useTranslation(["shell", "common"]);
  const { project } = useSidebarPlace();
  const account = useReadSession().data?.account;
  const admin = account?.role === "admin";
  const signedIn = account !== undefined && account !== null;
  return (
    <>
      <div className={cn("flex shrink-0 flex-col gap-1 p-2 pb-0", rail && "items-center")}>
        <div className={cn("flex items-center gap-2", rail && "flex-col")}>
          {/* Its name starts with the words it shows (WCAG 2.5.3): what a voice control says. The
              mark is a picture with no text of its own, which a name would have to repeat. */}
          <Link
            to="/"
            className="flex h-8 min-w-0 items-center gap-2 rounded-md px-1 font-semibold tracking-tight pointer-coarse:h-11"
            aria-label={t("productHome", { name: t("common:appName") })}
          >
            <img src="/app-icon.png" alt="" className="size-6 shrink-0 rounded-md" />
            {!rail && <span className="truncate">{t("common:appName")}</span>}
          </Link>
          {inDrawer ? (
            <Drawer.Close
              render={<IconButton size="icon-sm" className="ml-auto" label={t("nav.close")} />}
            >
              <X aria-hidden />
            </Drawer.Close>
          ) : (
            <IconButton
              size="icon-sm"
              className={cn(!rail && "ml-auto")}
              label={rail ? t("nav.expand") : t("nav.collapse")}
              shortcut="sidebar"
              onClick={() => setPreferences({ sidebar: rail ? "open" : "closed" })}
            >
              {rail ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
            </IconButton>
          )}
        </div>

        {/* Its name starts with the words it shows (WCAG 2.5.3); its key, drawn over its end, is
            no word of it: it is in `aria-keyshortcuts`, as on the buttons of an icon. */}
        <div className="group/palette relative my-1">
          <Tooltip content={t("nav.goToWithKey", { key: keyLabel(KEYMAP.palette.keys) })}>
            <button
              type="button"
              onClick={() => onOpenPalette()}
              aria-label={t("nav.goToHint")}
              aria-keyshortcuts={ariaKeyShortcuts(KEYMAP.palette.keys)}
              className={cn(
                "flex items-center gap-2 rounded-md border bg-background/60 text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11",
                rail ? RAIL_ITEM : "w-full px-2 py-1.5",
              )}
            >
              <Search aria-hidden className="size-4 shrink-0" />
              {!rail && <span>{t("nav.goTo")}</span>}
            </button>
          </Tooltip>
          {!rail && (
            <Kbd className="pointer-events-none absolute top-1/2 right-[calc(0.5rem+1px)] -translate-y-1/2 text-muted-foreground transition-colors group-hover/palette:text-foreground pointer-coarse:hidden">
              {keyLabel(KEYMAP.palette.keys)}
            </Kbd>
          )}
        </div>
      </div>

      {/* Alone to scroll, in its own place: the search and the settings stay in sight. */}
      <div
        data-scroll=""
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain p-2",
          // The rail keeps no gutter for a scroll bar: a gutter on its right put its icons a few
          // pixels left of those above and below it (Windows draws one). It still scrolls, by the
          // wheel or a swipe, with no bar.
          rail
            ? "[scrollbar-width:none] [scrollbar-gutter:auto]"
            : "[scrollbar-width:thin] [scrollbar-gutter:stable]",
        )}
      >
        <SidebarPlace rail={rail} />
      </div>

      <div className={cn("flex shrink-0 flex-col gap-0.5 border-t p-2", rail && "items-center")}>
        <PlaceLink
          // The project of the sidebar, when one is open: its own extensions come first there.
          link={extensionsLink({ project: project?.slug })}
          icon={<Puzzle aria-hidden />}
          label={t("common:nav.extensions")}
          rail={rail}
        />
        <PlaceLink
          link={guideLink()}
          icon={<BookOpen aria-hidden />}
          label={t("common:nav.guide")}
          rail={rail}
        />
        {admin && (
          <PlaceLink
            link={peopleLink()}
            icon={<Users aria-hidden />}
            label={t("common:nav.people")}
            rail={rail}
          />
        )}
        <NewerVersionLink rail={rail} />
        {signedIn && (
          <PlaceLink
            link={accountLink()}
            icon={
              account ? (
                <Avatar name={account.name} url={account.avatarUrl} size="sm" />
              ) : (
                <UserRound aria-hidden />
              )
            }
            label={t("common:nav.account")}
            rail={rail}
          />
        )}
        <PlaceLink
          link={settingsLink()}
          icon={<Settings aria-hidden />}
          label={t("common:nav.preferences")}
          rail={rail}
        />
        {/* A touch screen has no keyboard to learn. */}
        <Tooltip content={t("nav.shortcutsWithKey", { key: keyLabel(KEYMAP.shortcuts.keys) })}>
          <button
            type="button"
            onClick={() => onOpenShortcuts()}
            className={cn(ROW, "pointer-coarse:hidden", rail ? RAIL_ITEM : "px-2 py-1.5")}
          >
            <Keyboard aria-hidden />
            {rail ? (
              <span className="sr-only">{t("nav.shortcuts")}</span>
            ) : (
              <>
                <span>{t("nav.shortcuts")}</span>
                <Kbd className="ml-auto">?</Kbd>
              </>
            )}
          </button>
        </Tooltip>
        <SignOutButton rail={rail} />
      </div>
    </>
  );
}
