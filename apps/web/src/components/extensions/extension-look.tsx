import type { PlaceColor } from "@repo/schemas";
import { AppWindow, BadgeCheck, Blocks, Server, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionItem } from "#src/api/generated/api.schemas";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

/**
 * The colour of each type of extension (R14, 21 Dec feedback): every application type has the
 * same one whatever its language, and a module another. The language is a chip on the card, not a
 * second colour for the same type.
 */
const TYPE_COLOR: Record<ExtensionItem["type"], PlaceColor> = {
  "app-kind": "blue",
  module: "violet",
};

/** The colour of an extension: its type's. */
export function colorOf(extension: Pick<ExtensionItem, "type">) {
  return PLACE_COLOR[TYPE_COLOR[extension.type]];
}

const PALETTE = Object.keys(PLACE_COLOR) as PlaceColor[];

/**
 * The colour of one extension among those of a project, as its tag on a table tells them apart:
 * one of the palette that its id always gets. Not the colour of its type.
 */
export function tagColorOf(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PLACE_COLOR[PALETTE[hash % PALETTE.length]!];
}

/** The icon of what an extension brings: a server for an API, a window for a web app; blocks for a module. */
export const FAMILY_ICON = { api: Server, web: AppWindow } as const;

/** The mark of an extension: the icon of its family, on a tile of its type's colour. */
export function ExtensionMark({
  extension,
  className,
}: {
  extension: Pick<ExtensionItem, "type" | "family">;
  className?: string;
}) {
  const color = colorOf(extension);
  // A module brings no kind of application: blocks added to some.
  const Icon = extension.family === null ? Blocks : FAMILY_ICON[extension.family];
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-[10px] [&_svg]:size-5",
        color.tint,
        color.text,
        className,
      )}
    >
      <Icon />
    </span>
  );
}

/** Who stands behind it: the tool (official, a blue check) or anyone (community). */
export function TierBadge({ tier }: { tier: ExtensionItem["tier"] }) {
  const { t } = useTranslation("extensions");
  const Icon = tier === "official" ? BadgeCheck : Users;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 text-xs leading-5 font-medium [&_svg]:size-3.5",
        tier === "official" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      <Icon aria-hidden />
      {t(`tier.${tier}`)}
    </span>
  );
}

/** The projects of its uses, each once, in the order they come. */
export function projectsOf(extension: Pick<ExtensionItem, "uses">) {
  return [...new Map(extension.uses.map((use) => [use.projectId, use])).values()];
}
