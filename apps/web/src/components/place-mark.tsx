import type { PlaceColor, PlaceIcon } from "@repo/schemas";

import { projectImageUrl } from "#src/lib/project-images";
import { PLACE_COLOR, PLACE_ICON } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

const graphemes = new Intl.Segmenter("fr", { granularity: "grapheme" });

/** The first character of a name as a reader sees it: a whole emoji, a letter with its accent. */
function initialOf(name: string) {
  const [first] = graphemes.segment(name);
  return first?.segment ?? "";
}

/**
 * The mark of a project: its icon, or the first character of its name, on a tile of its colour.
 * Drawn beside its name, never instead of it.
 */
export function ProjectMark({
  project,
  className,
}: {
  project: {
    id?: string;
    name: string;
    icon: PlaceIcon | null;
    color: PlaceColor | null;
    iconImageAt?: string | null;
  };
  className?: string;
}) {
  const color = project.color ? PLACE_COLOR[project.color] : undefined;
  const Icon = project.icon ? PLACE_ICON[project.icon] : undefined;
  const image =
    project.id !== undefined
      ? projectImageUrl({ id: project.id, iconImageAt: project.iconImageAt }, "icon")
      : undefined;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5 shrink-0 place-items-center overflow-hidden rounded text-[0.65rem] font-semibold uppercase [&_svg]:size-3.5!",
        color ? cn(color.tint, color.text) : "bg-sidebar-accent",
        className,
      )}
    >
      {image ? (
        <img src={image} alt="" className="size-full object-cover" />
      ) : Icon ? (
        <Icon />
      ) : (
        initialOf(project.name)
      )}
    </span>
  );
}
