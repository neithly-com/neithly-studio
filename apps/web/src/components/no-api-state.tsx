import { Link } from "@tanstack/react-router";
import { Server } from "lucide-react";
import { useTranslation } from "react-i18next";

import { guideLink } from "#src/components/guide/guide";
import { StateBlock } from "#src/components/load-state";
import { buttonVariants } from "#src/components/ui/button";
import { type EnvironmentSlugs, environmentSettingsLink, projectEditorLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/** The tabs of the console that read what the APIs of an environment describe or hold. */
export type NoApiTab = "dashboard" | "workflows" | "flow" | "events" | "database" | "monitoring";

/**
 * What a console tab says, in the middle of its page, when its environment has no API to read: no
 * application deployed in it, or none connected yet. It names what the tab needs and gives the
 * way out, the settings of the environment where an address is added, as Runs and the dashboard do
 * for an application. An environment the tool deploys has no address to add: it says so instead,
 * and a project with no application at all sends to the editor, where one is created.
 */
export function NoApiState({
  tab,
  environment,
  place,
  deployedByTool,
  applications,
}: {
  tab: NoApiTab;
  /** Its name, as the page says it. */
  environment: string;
  place: EnvironmentSlugs;
  deployedByTool: boolean;
  /** How many applications the project has: with none, the way out is to create one. */
  applications: number;
}) {
  const { t } = useTranslation("common");
  const canWrite = useCanWrite();
  // Staging and Production: the developer hosts them, and the tool only connects (ADR 0020).
  // Local has no host, and is read by the browser.
  const hosted = !deployedByTool && place.environment !== "local";
  if (applications === 0) {
    return (
      <StateBlock
        icon={Server}
        className="mx-auto my-12 max-w-lg"
        heading={
          <h2 className="text-lg font-semibold text-foreground">{t("noApiState.noneHeading")}</h2>
        }
        actions={
          canWrite ? (
            <Link {...projectEditorLink(place.project)} className={buttonVariants()}>
              {t("noApiState.create")}
            </Link>
          ) : undefined
        }
      >
        <p>{t(`noApiState.needs.${tab}`)}</p>
        {canWrite && <p>{t("noApiState.noneBody")}</p>}
      </StateBlock>
    );
  }
  return (
    <StateBlock
      icon={Server}
      className="mx-auto my-12 max-w-lg"
      heading={
        <h2 className="text-lg font-semibold text-foreground">
          {t("noApiState.heading", { name: environment })}
        </h2>
      }
      actions={
        deployedByTool || (!canWrite && !hosted) ? undefined : (
          <>
            {canWrite && (
              <Link {...environmentSettingsLink(place)} className={buttonVariants()}>
                {t("noApiState.action")}
              </Link>
            )}
            {hosted && (
              <Link
                {...guideLink("environments", "staging-and-production")}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("noApiState.guide")}
              </Link>
            )}
          </>
        )
      }
    >
      {!(hosted && canWrite) && <p>{t(`noApiState.needs.${tab}`)}</p>}
      {canWrite && (
        <p>
          {t(
            deployedByTool
              ? "noApiState.byTool"
              : hosted
                ? "noApiState.setupHosted"
                : "noApiState.setup",
          )}
        </p>
      )}
    </StateBlock>
  );
}
