import { Menu } from "@base-ui/react/menu";
import { PLACE_COLORS, type PlaceColor } from "@repo/schemas";
import { Ban, Image } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { renameProject } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { FormError } from "#src/components/form";
import { refusalOf, useWriteProject } from "#src/components/project-writes";
import { Button } from "#src/components/ui/button";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

// The band at the top of the page of a project, as in Notion (VP-3): one of the colours of the
// console, set and changed from the page itself, kept with the project. A project with none shows
// only the button that adds one, under its heading.

/** What sets and changes the banner of a project, with the refusal it met. */
function useBanner(project: Project) {
  const write = useWriteProject();
  const [failure, setFailure] = useState<string>();
  const choose = async (banner: PlaceColor | null) => {
    setFailure(undefined);
    try {
      // The name goes with it: the form of the settings sends it whole.
      const saved = await renameProject(project.id, { name: project.name, banner });
      write(project.id, (current) => ({ ...current, banner: saved.banner }));
    } catch (error) {
      setFailure(refusalOf(error as Error & { status?: number }));
    }
  };
  return { choose, failure };
}

/** The band itself, above the heading: nothing when the project has none, so the heading of every
 * page stays at one height. */
export function ProjectBannerBand({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  if (!project.banner) return null;
  return (
    <div
      role="img"
      aria-label={t("banner.of", { color: t(`appearance.colors.${project.banner}`) })}
      className={cn("h-24 rounded-xl", PLACE_COLOR[project.banner].swatch)}
    />
  );
}

/** The menu that adds, changes or takes away the banner, under the heading. */
export function ProjectBannerMenu({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  const { choose, failure } = useBanner(project);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex">
        <MenuRoot>
          <Menu.Trigger
            render={
              <Button variant="ghost" size="sm">
                <Image aria-hidden />
                {project.banner ? t("banner.change") : t("banner.add")}
              </Button>
            }
          />
          <MenuPopup className="w-56">
            {PLACE_COLORS.map((color) => (
              <Menu.Item key={color} className={menuItem} onClick={() => void choose(color)}>
                <span
                  aria-hidden
                  className={cn("size-4 rounded-full", PLACE_COLOR[color].swatch)}
                />
                <span className="min-w-0 flex-1 truncate">{t(`appearance.colors.${color}`)}</span>
              </Menu.Item>
            ))}
            {project.banner && (
              <Menu.Item className={menuItem} onClick={() => void choose(null)}>
                <Ban aria-hidden className="size-4 text-muted-foreground" />
                {t("banner.remove")}
              </Menu.Item>
            )}
          </MenuPopup>
        </MenuRoot>
      </div>
      <FormError message={failure} />
    </div>
  );
}
