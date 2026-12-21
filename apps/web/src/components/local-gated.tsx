import { Link, useParams } from "@tanstack/react-router";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

import { useReleasesUrl } from "#src/components/desktop-installers";
import { usePlace } from "#src/components/environment-state";
import { LinkIllustration, useLocalKey } from "#src/components/local-link";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { environmentCrumbs, PageHeader } from "#src/components/page-header";
import { buttonVariants } from "#src/components/ui/button";
import { inDesktop } from "#src/lib/desktop";
import { overviewLink } from "#src/lib/links";

/** The pages of an environment that read it, by their name in the navigation. */
type GatedPage =
  | "monitoring"
  | "flow"
  | "workflows"
  | "runs"
  | "events"
  | "database"
  | "applications";

/**
 * A page of Local that this browser cannot read yet, its key not pasted: the setup alone, centred,
 * with no title (docs/dev/interface.md), and the way to the dashboard, where Local is linked. The
 * page itself is not drawn, so it asks Local nothing without its key. Any other environment, or
 * Local once linked, shows the page.
 */
export function LocalGated({ page, children }: { page: GatedPage; children: ReactNode }) {
  const { t } = useTranslation(["environments", "common"]);
  const releasesUrl = useReleasesUrl();
  const id = useId();
  const params = useParams({ strict: false });
  const { project, environment, place } = usePlace(params.project ?? "", params.environment ?? "");
  const key = useLocalKey(place?.projectId ?? "", place?.environmentId ?? "");
  if (!project || !environment || !place || !environment.readByBrowser || key !== null) {
    return children;
  }
  const desktop = inDesktop();
  const name = t(`common:nav.${page}`);
  const crumbs = environmentCrumbs(
    place,
    { project: project.name, environment: environment.name, missing: false },
    { label: name },
  );
  return (
    <>
      <PageTitle parts={[name, environment.name, project.name]} />
      <PageHeader crumbs={crumbs} environment={environment} />
      <PageBody
        width="narrow"
        className="min-h-[calc(100dvh-var(--header-h)-var(--safe-bottom))] items-center justify-center gap-5 text-center text-balance"
      >
        <LinkIllustration label={t("local.illustration")} />
        <section aria-labelledby={id} className="flex max-w-md flex-col items-center gap-2">
          <h2 id={id} className="text-lg font-semibold">
            {t(desktop ? "local.unlinked.title" : "local.desktopOnly.title")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(desktop ? "local.unlinked.hint" : "local.desktopOnly.hint")}
          </p>
        </section>
        {desktop ? (
          <Link {...overviewLink(place)} className={buttonVariants()}>
            {t("local.unlinked.action")}
          </Link>
        ) : (
          <a href={releasesUrl} target="_blank" rel="noreferrer" className={buttonVariants()}>
            {t("local.desktopOnly.action")}
          </a>
        )}
      </PageBody>
    </>
  );
}
