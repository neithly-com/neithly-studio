import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { ROLES, type Role } from "@repo/schemas";
import { Check, Code, Eye, Layers, type LucideIcon, Shield } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useListProjects } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { SearchField } from "#src/components/list-head";
import { QueryState } from "#src/components/load-state";
import { ProjectMark } from "#src/components/place-mark";
import { Checkbox } from "#src/components/ui/checkbox";
import { CutText } from "#src/components/ui/cut-text";
import { RequiredTag } from "#src/components/ui/required-label";
import { fold } from "#src/lib/fold";
import { cn } from "#src/lib/utils";

/** What someone may do, and where: their role, and the projects they see (ADR 0066). */
export type Access = { role: Role; projectIds: string[] };

const ROLE_ICON: Record<Role, LucideIcon> = { admin: Shield, developer: Code, reader: Eye };

/** The role and the projects of a person or of a link: the same fields to invite and to change. */
export function AccessFields({
  value,
  disabled = false,
  onChange,
}: {
  value: Access;
  disabled?: boolean;
  onChange: (access: Access) => void;
}) {
  const { t } = useTranslation("accounts");
  const id = useId();
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="flex items-center gap-2">
          <span id={`${id}-role`} className="text-sm font-medium">
            {t("access.role")}
          </span>
          <RequiredTag />
        </span>
        <RoleCards
          labelledBy={`${id}-role`}
          value={value.role}
          disabled={disabled}
          onChange={(role) => onChange({ ...value, role })}
        />
      </div>
      <div role="group" aria-labelledby={`${id}-projects`} className="flex min-w-0 flex-col gap-2">
        <div className="flex items-baseline gap-2 text-sm">
          <span id={`${id}-projects`} className="font-medium">
            {t("access.projects")}
          </span>
          {value.role !== "admin" && (
            <span className="text-muted-foreground">
              {t("access.chosen", { count: value.projectIds.length })}
            </span>
          )}
        </div>
        {value.role === "admin" ? (
          <p className="flex items-center gap-2.5 rounded-lg border p-3 text-sm text-muted-foreground">
            <Layers aria-hidden className="size-4 shrink-0" />
            {t("access.adminSeesAll")}
          </p>
        ) : (
          <ProjectChecklist
            chosen={value.projectIds}
            onChange={(projectIds) => onChange({ ...value, projectIds })}
          />
        )}
      </div>
    </fieldset>
  );
}

function RoleCards({
  labelledBy,
  value,
  disabled,
  onChange,
}: {
  labelledBy: string;
  value: Role;
  disabled: boolean;
  onChange: (role: Role) => void;
}) {
  const { t } = useTranslation("accounts");
  const id = useId();
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      value={value}
      disabled={disabled}
      onValueChange={(role) => onChange(role)}
      className="grid gap-2 sm:grid-cols-3"
    >
      {ROLES.map((role) => {
        const Icon = ROLE_ICON[role];
        return (
          <Radio.Root
            key={role}
            value={role}
            aria-labelledby={`${id}-${role}`}
            aria-describedby={`${id}-${role}-hint`}
            className="flex cursor-pointer flex-col gap-1 rounded-lg border border-input p-3 text-left outline-none hover:not-data-checked:border-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-primary data-checked:bg-primary/10 forced-colors:data-checked:border-[Highlight] data-disabled:cursor-not-allowed data-disabled:opacity-70"
          >
            <span className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:shrink-0">
              <Icon aria-hidden />
              <span id={`${id}-${role}`}>{t(`roles.${role}`)}</span>
              <Radio.Indicator className="ml-auto text-primary">
                <Check aria-hidden />
              </Radio.Indicator>
            </span>
            <span id={`${id}-${role}-hint`} className="text-xs text-muted-foreground">
              {t(`roleHints.${role}`)}
            </span>
          </Radio.Root>
        );
      })}
    </RadioGroup>
  );
}

/**
 * Every project with a box to tick, found by a search: whoever gives access sees at once what is
 * given and what is not.
 */
function ProjectChecklist({
  chosen,
  onChange,
}: {
  chosen: string[];
  onChange: (projectIds: string[]) => void;
}) {
  const { t } = useTranslation(["accounts", "common"]);
  const projects = useListProjects();
  const [query, setQuery] = useState("");
  return (
    <QueryState
      query={projects}
      loading={t("common:loading.projects")}
      error={t("common:failed.projects")}
    >
      {({ projects: list }) => {
        if (list.length === 0) {
          return (
            <p className="rounded-lg border p-3 text-sm text-muted-foreground">
              {t("accounts:access.noneYet")}
            </p>
          );
        }
        const shown = list.filter((project) => fold(project.name).includes(fold(query.trim())));
        return (
          <div className="flex min-w-0 flex-col rounded-lg border border-input">
            <div className="flex border-b p-1.5">
              <SearchField label={t("accounts:access.search")} value={query} onChange={setQuery} />
            </div>
            {shown.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">{t("accounts:access.noMatch")}</p>
            ) : (
              <ul className="flex max-h-56 flex-col gap-px overflow-y-auto p-1.5">
                {shown.map((project) => (
                  <ProjectBox
                    key={project.id}
                    project={project}
                    checked={chosen.includes(project.id)}
                    onChange={(checked) =>
                      onChange(
                        checked
                          ? [...chosen, project.id]
                          : chosen.filter((other) => other !== project.id),
                      )
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        );
      }}
    </QueryState>
  );
}

function ProjectBox({
  project,
  checked,
  onChange,
}: {
  project: Project;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <li>
      <label
        className={cn(
          "flex min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent pointer-coarse:min-h-11",
          checked && "bg-primary/10",
        )}
      >
        <Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <ProjectMark project={project} />
        <CutText title={project.name} className="min-w-0 truncate">
          {project.name}
        </CutText>
      </label>
    </li>
  );
}
