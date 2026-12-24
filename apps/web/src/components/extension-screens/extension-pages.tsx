import { sayIn } from "@repo/schemas";
import { Puzzle } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Project } from "#src/api/generated/api.schemas";
import { useProjectScreens } from "#src/components/extension-screens/use-screens";
import { PlaceLink } from "#src/components/sidebar-place";
import { filling, PROJECT_PAGE_SLOT } from "#src/lib/extension-screens";
import { extensionScreenLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/**
 * The pages extensions add to a project, in a group of their own under the project's own places
 * (ADR 0090): nothing while no extension brings one, so that a project without them looks as it did.
 */
export function ExtensionPages({ project, rail }: { project: Project; rail: boolean }) {
  const { t, i18n } = useTranslation("screens");
  const { branch, screens } = useProjectScreens(project);
  const pages = filling(screens, PROJECT_PAGE_SLOT, "multiple");
  if (pages.length === 0) return null;
  return (
    <div className="flex flex-col gap-0.5">
      {!rail && (
        <div className="px-2 pt-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t("nav")}
        </div>
      )}
      <div className={cn("flex flex-col gap-0.5", rail && "items-center pt-2")}>
        {pages.map(({ extension, screen, messages }) => (
          <PlaceLink
            key={`${extension}/${screen.id}`}
            link={extensionScreenLink(project.slug, extension, screen.id, branch)}
            icon={<Puzzle aria-hidden />}
            label={sayIn(i18n.language, screen.title, messages)}
            rail={rail}
          />
        ))}
      </div>
    </div>
  );
}
