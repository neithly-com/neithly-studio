import { Link, useMatches, useRouter } from "@tanstack/react-router";
import { CircleHelp } from "lucide-react";
import { useTranslation } from "react-i18next";

import { guideLink } from "#src/components/guide/guide";
import { type GuidePage } from "#src/components/guide/guide-pages";
import { buttonVariants } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

const ENVIRONMENT = "/projects/$project/environments/$environment";

/**
 * The section of the user guide that says how each page works (#567), by the id of its route. A
 * page that is not in it has no help button. A test checks that each section is in the guide.
 */
export const HELP_OF: Readonly<Record<string, { page: GuidePage; section?: string }>> = {
  "/": { page: "first-project" },
  "/projects/new/": { page: "first-project", section: "1-create-the-project" },
  "/projects/$project/": { page: "projects" },
  "/projects/$project/settings/": { page: "projects", section: "applications" },
  "/projects/$project/editor/": { page: "editor" },
  "/projects/$project/monitoring/": { page: "runs", section: "monitoring" },
  "/extensions/": { page: "extensions" },
  [`${ENVIRONMENT}/`]: { page: "environments" },
  [`${ENVIRONMENT}/settings/`]: { page: "environments", section: "staging-and-production" },
  [`${ENVIRONMENT}/apps/$app/`]: { page: "projects", section: "applications" },
  [`${ENVIRONMENT}/workflows/`]: { page: "workflows" },
  [`${ENVIRONMENT}/workflows/$workflow/`]: { page: "workflows" },
  [`${ENVIRONMENT}/events/`]: { page: "workflows" },
  [`${ENVIRONMENT}/flux/`]: { page: "events-and-flow", section: "the-flow" },
  [`${ENVIRONMENT}/runs/`]: { page: "runs", section: "find-a-run" },
  [`${ENVIRONMENT}/runs/$runId/`]: { page: "runs", section: "read-a-run" },
  [`${ENVIRONMENT}/monitoring/`]: { page: "runs", section: "monitoring" },
  [`${ENVIRONMENT}/database/`]: { page: "runs", section: "the-database" },
  [`${ENVIRONMENT}/migration/`]: { page: "environments", section: "when-a-migration-blocks-dev" },
};

/**
 * The « ? » of the header: the section of the guide about the page shown, in the language of the
 * console. Nothing on a page the guide does not cover.
 */
export function HelpButton() {
  // A header drawn outside the router (a test of the foundations) has no page to help with.
  const router = useRouter({ warn: false }) as ReturnType<typeof useRouter> | null;
  return router ? <HelpLink /> : null;
}

function HelpLink() {
  const { t } = useTranslation("shell");
  const matches = useMatches();
  const help = HELP_OF[matches.at(-1)?.routeId ?? ""];
  if (!help) return null;
  return (
    <Tooltip content={t("help.open")}>
      <Link
        {...guideLink(help.page, help.section)}
        aria-label={t("help.open")}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "shrink-0 text-muted-foreground hover:text-foreground",
        )}
      >
        <CircleHelp aria-hidden />
      </Link>
    </Tooltip>
  );
}
