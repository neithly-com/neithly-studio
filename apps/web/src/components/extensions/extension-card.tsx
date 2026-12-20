import { Link, type LinkProps } from "@tanstack/react-router";
import { AppWindow, FolderOpen, Wrench } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionItem } from "#src/api/generated/api.schemas";
import {
  colorOf,
  ExtensionMark,
  projectsOf,
  TierBadge,
} from "#src/components/extensions/extension-look";
import { textLink } from "#src/components/ui/text-link";
import { cn } from "#src/lib/utils";

/**
 * The card of an extension, as the projects have theirs: a band of its language's colour, its mark,
 * its name and where it comes from, who stands behind it, what it is for, what it brings, and how
 * many applications use it, with its version. Its name opens its panel (`link`).
 */
export function ExtensionCard({
  extension,
  link,
  current,
  heading: Heading = "h2",
}: {
  extension: ExtensionItem;
  link: LinkProps;
  /** Its panel is the one open. */
  current: boolean;
  heading?: "h2" | "h3";
}) {
  const { t } = useTranslation("extensions");
  const color = colorOf(extension);
  const projects = projectsOf(extension);
  return (
    <li
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-foreground/30",
        current && "border-primary/60 ring-2 ring-primary/30",
      )}
    >
      {/* A thin band of its colour, as a project's banner, lower: an extension is no place. */}
      <div aria-hidden className={cn("h-1.5 shrink-0", color.swatch)} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex min-w-0 items-start gap-3">
          <ExtensionMark extension={extension} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Heading className="min-w-0 text-base font-semibold">
              {/* The whole card is its target, its name what a screen reader hears. */}
              <Link
                {...link}
                aria-current={current || undefined}
                className={cn(
                  textLink,
                  "outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring",
                )}
              >
                {extension.name}
              </Link>
            </Heading>
            <span
              className="truncate font-mono text-xs text-muted-foreground"
              title={extension.source.repository}
            >
              {extension.source.repository}
            </span>
          </div>
          <TierBadge tier={extension.tier} />
        </div>
        {extension.description !== null && (
          <p className="line-clamp-2 text-sm text-muted-foreground" title={extension.description}>
            {extension.description}
          </p>
        )}
        <ul className="flex min-w-0 flex-wrap gap-1.5 text-xs">
          <li className={cn("rounded-md px-1.5 leading-5 font-medium", color.tint, color.text)}>
            {t(`type.${extension.type}`)}
          </li>
          {extension.language !== null && (
            <li className="rounded-md border px-1.5 leading-5">{extension.language}</li>
          )}
          {extension.family !== null && (
            <li className="rounded-md border px-1.5 leading-5">
              {t(`family.${extension.family}`)}
            </li>
          )}
          {extension.tools.length > 0 && (
            <li
              className="inline-flex items-center gap-1 rounded-md border px-1.5 leading-5"
              title={extension.tools.map((tool) => `${tool.name} ${tool.version}`).join(" · ")}
            >
              <Wrench aria-hidden className="size-3 text-muted-foreground" />
              {extension.tools.map((tool) => tool.name).join(", ")}
            </li>
          )}
        </ul>
        <div className="mt-auto flex min-w-0 items-center gap-3 border-t pt-2.5 text-xs text-muted-foreground">
          {extension.uses.length === 0 ? (
            <span className="flex-1">{t("card.unused")}</span>
          ) : (
            <span className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <AppWindow aria-hidden className="size-3.5" />
                {t("card.applications", { count: extension.uses.length })}
              </span>
              <span className="inline-flex items-center gap-1">
                <FolderOpen aria-hidden className="size-3.5" />
                {t("card.projects", { count: projects.length })}
              </span>
            </span>
          )}
          <span className="font-mono text-foreground">{extension.version}</span>
        </div>
      </div>
    </li>
  );
}
