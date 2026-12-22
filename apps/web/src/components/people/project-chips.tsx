import type { Role } from "@repo/schemas";
import { Layers, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useListProjects } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { ProjectMark } from "#src/components/place-mark";
import { CutText } from "#src/components/ui/cut-text";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

const CHIP =
  "inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-md border px-1.5 text-xs [&_svg]:size-3.5 [&_svg]:shrink-0";

/** The role of a person, or of a link. */
export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  const { t } = useTranslation("accounts");
  return (
    <span className={cn("rounded-md bg-accent px-2 py-0.5 text-xs whitespace-nowrap", className)}>
      {t(`roles.${role}`)}
    </span>
  );
}

/**
 * The projects someone sees (ADR 0066), or will see with a link: every one for an admin, else each
 * by its mark and name. Past `max`, the others are counted, and named in the tooltip of the count.
 */
export function ProjectChips({
  role,
  projectIds,
  max = Number.POSITIVE_INFINITY,
}: {
  role: Role;
  projectIds: string[];
  max?: number;
}) {
  const { t } = useTranslation("accounts");
  const projects = useListProjects().data?.projects;
  if (role === "admin") {
    return (
      <Chip className="text-muted-foreground">
        <Layers aria-hidden />
        {t("access.everyProject")}
      </Chip>
    );
  }
  if (projectIds.length === 0) {
    return (
      <Chip className="border-status-waiting/35 text-status-waiting">
        <TriangleAlert aria-hidden />
        {t("access.noProject")}
      </Chip>
    );
  }
  // Until the projects are read, nothing is said rather than a number that then changes.
  if (projects === undefined) {
    return null;
  }
  const theirs = projects.filter((project) => projectIds.includes(project.id));
  const others = theirs.slice(max);
  return (
    <>
      {theirs.slice(0, max).map((project) => (
        <ProjectChip key={project.id} project={project} />
      ))}
      {others.length > 0 && (
        <Tooltip content={others.map((project) => project.name).join(", ")}>
          <span className={CHIP}>
            <span aria-hidden>+{others.length}</span>
            <span className="sr-only">{others.map((project) => project.name).join(", ")}</span>
          </span>
        </Tooltip>
      )}
    </>
  );
}

function ProjectChip({ project }: { project: Project }) {
  return (
    <Chip className="pl-1">
      <ProjectMark project={project} className="size-4 text-[0.55rem] [&_svg]:size-3!" />
      <CutText title={project.name} className="max-w-40 min-w-0 truncate">
        {project.name}
      </CutText>
    </Chip>
  );
}

function Chip({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn(CHIP, className)}>{children}</span>;
}
