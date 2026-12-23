import { useTranslation } from "react-i18next";

import type { Project } from "#src/api/generated/api.schemas";
import { projectImageUrl } from "#src/lib/project-images";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

// The band at the top of the page of a project, as in Notion (VP-3): an image, or one of the colours
// of the console. It is set and changed in the settings of the project (« Apparence »), where its
// image is chosen; the page only shows it.

/**
 * The band itself, above the heading: nothing when the project has none, so the heading of every
 * page stays at one height.
 */
export function ProjectBannerBand({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  const url = projectImageUrl(project, "banner");
  if (url) {
    return (
      <div
        role="img"
        aria-label={t("banner.image")}
        className="h-24 overflow-hidden rounded-xl sm:h-32"
      >
        <img src={url} alt="" className="size-full object-cover" />
      </div>
    );
  }
  if (!project.banner) return null;
  return (
    <div
      role="img"
      aria-label={t("banner.of", { color: t(`appearance.colors.${project.banner}`) })}
      className={cn("h-24 rounded-xl sm:h-32", PLACE_COLOR[project.banner].swatch)}
    />
  );
}
