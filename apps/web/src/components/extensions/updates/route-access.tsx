import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import type { FoldItem } from "#src/components/fold-list";
import { menuItem, MenuPopup, MenuRoot } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

type Settled = ExtensionPreview["routeSettings"][number];
type Choice = "before" | "extension";
/** By the key of the extension, then by route: `openRoutes` of the add. */
type Open = Record<string, Record<string, Choice>>;
/** What was chosen, and what the menu offered then: a choice does not stand for other settings. */
type Chosen = Record<string, { choice: Choice; offered: string }>;
/** What a line of the list says of a route. */
type Said = Pick<FoldItem, "alert" | "end"> & { note?: string };

// Absent from an API older than this console, as the desktop's may be.
const settingsIn = (preview: ExtensionPreview | undefined): readonly Settled[] =>
  preview?.routeSettings ?? [];

const idOf = ({ extension, route }: Settled) => `${extension} ${route}`;
const offeredBy = ({ from, own, access, rateLimit }: Settled) =>
  JSON.stringify([from, own, access, rateLimit]);
const chosenFor = (chosen: Chosen, settled: Settled) => {
  const mine = chosen[idOf(settled)];
  return mine?.offered === offeredBy(settled) ? mine.choice : undefined;
};

/**
 * What the person chose for the routes that come closed. Kept apart from the plan: opening one
 * changes no file but the lock and the list of the application, which it writes anyway.
 */
export function useRouteChoice(preview: ExtensionPreview | undefined) {
  const [open, setOpen] = useState<Chosen>({});
  // One chosen for a route that no longer comes closed, after another setting, is not sent.
  const sent: Open = {};
  for (const settled of settingsIn(preview)) {
    const { state, extension, route } = settled;
    const chosen = chosenFor(open, settled);
    if (state === "closed" && chosen !== undefined) {
      sent[extension] = { ...sent[extension], [route]: chosen };
    }
  }
  return {
    choice: {
      open,
      onOpen: (settled: Settled, choice: Choice | undefined) =>
        setOpen((before) => {
          const { [idOf(settled)]: _, ...others } = before;
          return choice === undefined
            ? others
            : { ...others, [idOf(settled)]: { choice, offered: offeredBy(settled) } };
        }),
    },
    sent: Object.keys(sent).length > 0 ? { openRoutes: sent } : {},
    reset: () => setOpen({}),
  };
}
export type RouteChoice = ReturnType<typeof useRouteChoice>["choice"];

/** Who may call a route and its limit, in a few words: "a user signed in, 3 per 60 s". */
export function useSettingsSaid() {
  const { t } = useTranslation("extensions");
  return ({ access, rateLimit }: Pick<Settled, "access" | "rateLimit">) =>
    [
      ...(access === undefined
        ? []
        : [
            typeof access === "object"
              ? t("updates.routes.role", { role: access.role })
              : t(`updates.routes.who.${access}`),
          ]),
      ...(rateLimit === undefined
        ? []
        : [
            rateLimit === null ? t("updates.routes.noLimit") : t("updates.routes.limit", rateLimit),
          ]),
    ].join(", ");
}

/**
 * What the lines of the routes say of the settings of the project, and the menu of those that come
 * closed; `others` are the ones of the extensions updated along, which the list has no line for.
 */
export function useSettledRoutes(choice: RouteChoice | undefined) {
  const { t } = useTranslation("extensions");
  const said = useSettingsSaid();
  const line = (each: Settled): Said => {
    const settings = said(each);
    if (each.state === "kept") return { note: t("updates.routes.kept", { settings }) };
    return {
      alert: true,
      note: t("updates.routes.closed", { from: each.from ?? "", settings }),
      ...(choice === undefined
        ? {}
        : { end: (name: string) => <AccessMenu labelledBy={name} route={each} choice={choice} /> }),
    };
  };
  /** The extension asked for is the last of those written. */
  const isOwn = (preview: ExtensionPreview, { extension }: Settled) =>
    extension === (preview.set.at(-1)?.key ?? extension);
  return {
    of: (preview: ExtensionPreview, route: string): Said => {
      const own = settingsIn(preview).find((each) => each.route === route && isOwn(preview, each));
      return own === undefined ? {} : line(own);
    },
    others: (preview: ExtensionPreview): FoldItem[] =>
      settingsIn(preview)
        .filter((each) => each.state === "closed" && !isOwn(preview, each))
        .map((each) => {
          const [method = "", path = ""] = each.route.split(" ");
          const label = t("add.ofExtension", { label: path, name: each.name });
          return {
            key: `${each.extension} ${each.route}`,
            name: label,
            method,
            code: true,
            ...line(each),
          };
        }),
    foot: (preview: ExtensionPreview) =>
      settingsIn(preview).some(({ state }) => state === "closed")
        ? { foot: t("updates.routes.foot") }
        : {},
  };
}

/** Who may call a route that comes closed: nobody until the person says so. */
function AccessMenu({
  labelledBy,
  route,
  choice: { open, onOpen },
}: {
  labelledBy: string;
  route: Settled;
  choice: RouteChoice;
}) {
  const { t } = useTranslation("extensions");
  const said = useSettingsSaid();
  const chosen = chosenFor(open, route);
  // Closed already before: the first choice says it.
  const choices: (Choice | "closed")[] =
    route.access === "closed" ? ["closed", "extension"] : ["closed", "before", "extension"];
  const hint = {
    closed: t("updates.routes.nobody"),
    before: said(route),
    extension: route.own === null ? t("updates.routes.unread") : said({ access: route.own }),
  };
  const now: Choice | "closed" = chosen ?? "closed";
  const Icon = now === "closed" ? Lock : LockOpen;
  return (
    <MenuRoot>
      <Menu.Trigger
        aria-labelledby={`${labelledBy} ${labelledBy}-access`}
        className="flex h-8 w-52 max-w-[45%] shrink-0 items-center gap-2 rounded-lg border border-input px-2.5 text-sm outline-none hover:border-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/14 pointer-coarse:h-11"
      >
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span id={`${labelledBy}-access`} className="min-w-0 flex-1 truncate text-left">
          {t(`updates.routes.choice.${now}`)}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Menu.Trigger>
      <MenuPopup align="end" className="w-72">
        <Menu.RadioGroup
          value={now}
          onValueChange={(next: Choice | "closed") =>
            onOpen(route, next === "closed" ? undefined : next)
          }
        >
          {choices.map((each) => (
            <Menu.RadioItem
              key={each}
              value={each}
              closeOnClick
              className={cn(menuItem, "justify-between")}
            >
              <span className="flex min-w-0 flex-col">
                <span>{t(`updates.routes.choice.${each}`)}</span>
                <span className="text-xs text-muted-foreground first-letter:uppercase">
                  {hint[each]}
                </span>
              </span>
              <Menu.RadioItemIndicator>
                <Check aria-hidden className="size-3.5 text-primary" />
              </Menu.RadioItemIndicator>
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </MenuPopup>
    </MenuRoot>
  );
}
