import type { PlaceColor } from "@repo/schemas";
import { AppWindow, BadgeCheck, Server, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionItem } from "#src/api/generated/api.schemas";
import { PLACE_COLOR } from "#src/lib/appearance";
import { cn } from "#src/lib/utils";

/** The colour of a language, near the one its own community gives it: Python yellow, Go blue… */
const LANGUAGE_COLOR: Record<string, PlaceColor> = {
  typescript: "blue",
  javascript: "amber",
  python: "amber",
  go: "sky",
  rust: "orange",
  java: "orange",
  ruby: "red",
  php: "violet",
  elixir: "violet",
  csharp: "green",
};

const PALETTE = Object.keys(PLACE_COLOR) as PlaceColor[];

/** The colour of an extension: its language's, else one of the palette that its name always gets. */
export function colorOf(extension: Pick<ExtensionItem, "language" | "id">) {
  const known = LANGUAGE_COLOR[extension.language.toLowerCase()];
  if (known) return PLACE_COLOR[known];
  let hash = 0;
  for (const char of extension.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PLACE_COLOR[PALETTE[hash % PALETTE.length]!];
}

/** The icon of what an extension brings: a server for an API, a window for a web app. */
export const FAMILY_ICON = { api: Server, web: AppWindow } as const;

/** The mark of an extension: the icon of its family, on a tile of its language's colour. */
export function ExtensionMark({
  extension,
  className,
}: {
  extension: Pick<ExtensionItem, "language" | "id" | "family">;
  className?: string;
}) {
  const color = colorOf(extension);
  const Icon = FAMILY_ICON[extension.family];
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

/** Where it comes from, in one line: its repository, or « Intégrée ». */
export function sourceOf(extension: Pick<ExtensionItem, "source">, builtIn: string) {
  return extension.source.kind === "github" ? extension.source.repository : builtIn;
}

/** The projects of its uses, each once, in the order they come. */
export function projectsOf(extension: Pick<ExtensionItem, "uses">) {
  return [...new Map(extension.uses.map((use) => [use.projectId, use])).values()];
}
