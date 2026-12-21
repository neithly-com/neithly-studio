import { MAX_PROJECT_TAGS, PROJECT_DESCRIPTION_MAX, renameProjectSchema } from "@repo/schemas";
import { useNavigate } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  deleteProject,
  renameProject,
  useGetRepository,
  useListProjects,
} from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { AppearanceFields } from "#src/components/appearance-fields";
import { ConfirmDeletion } from "#src/components/confirm-deletion";
import { EditorDefaults } from "#src/components/editor-defaults";
import { FormError } from "#src/components/form";
import {
  refusalOf,
  useWriteProject,
  type WriteProject as Write,
} from "#src/components/project-writes";
import { RepositorySection } from "#src/components/repository-settings";
import { ToolCodeSection } from "#src/components/tool-code";
import { Button } from "#src/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { type PageTab, PageTabs } from "#src/components/ui/page-tabs";
import { Select } from "#src/components/ui/select";
import { Textarea } from "#src/components/ui/textarea";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { UnrecognisedFolders } from "#src/components/unrecognised-folders";
import { useApplicationsRead } from "#src/lib/applications-read";
import { fieldErrors } from "#src/lib/data/field-errors";
import { homeLink } from "#src/lib/links";

/** The tabs of the settings of a project, in their order (V2-reglages). */
export const PROJECT_SETTINGS_TABS = ["general", "editor", "repository", "update"] as const;
export type ProjectSettingsTab = (typeof PROJECT_SETTINGS_TABS)[number];

/**
 * The settings of a project, in tabs: « Général » (the project, its deletion),
 * « Éditeur » and « Dépôt ». The tabs of the mockup with nothing behind them yet (Variables, IA,
 * Journal) are left out.
 */
export function ProjectSettings({
  project,
  tab,
  onTab,
}: {
  project: Project;
  tab: ProjectSettingsTab;
  onTab: (tab: ProjectSettingsTab) => void;
}) {
  const { t } = useTranslation("projects");
  const id = useId();
  const write = useWriteProject();
  const navigate = useNavigate();
  const read = useApplicationsRead(project.id);
  const keys = project.environments.flatMap((environment) =>
    environment.deployments.filter((deployment) => deployment.keySetAt !== null),
  );
  const repository = useGetRepository(project.id).data;
  // Until the repository is read, what it would lose is said all the same.
  const hasRepository = repository === undefined || repository.createdAt !== null;
  const onlyHere = repository !== undefined && hasRepository && repository.remote === null;
  const dev = project.environments.find((environment) => environment.deployedByTool);
  const general = (
    <>
      <NameSection project={project} write={write} />

      <UnrecognisedFolders project={project} read={read.data} />

      <section
        aria-labelledby={`${id}-danger`}
        className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4"
      >
        <h2 id={`${id}-danger`} className="text-base font-semibold">
          {t("settings.danger")}
        </h2>
        <p className="text-sm">
          {t(hasRepository ? "settings.deleteHint" : "settings.deleteHintNoRepository", {
            name: project.name,
          })}
        </p>
        <div>
          <ConfirmDeletion
            kind="project"
            name={project.name}
            label={t("settings.delete")}
            deletes={
              hasRepository
                ? [
                    repository?.remote
                      ? t("settings.deletes.copy", { url: repository.remote.url })
                      : onlyHere
                        ? t("settings.deletes.onlyRepository")
                        : t("settings.deletes.repository"),
                    t("settings.deletes.drafts"),
                    ...(dev ? [t("settings.deletes.dev", { name: dev.name })] : []),
                  ]
                : []
            }
            forgets={[
              ...(project.environments.length > 0
                ? [
                    t("settings.forgets.environments", {
                      count: project.environments.length,
                      names: project.environments.map((environment) => environment.name).join(", "),
                    }),
                  ]
                : []),
              ...(keys.length > 0 ? [t("settings.forgets.keys", { count: keys.length })] : []),
              ...(project.applications.length > 0
                ? [
                    t("settings.forgets.applications", {
                      count: project.applications.length,
                      names: project.applications.map((application) => application.name).join(", "),
                    }),
                  ]
                : []),
              t("settings.forgets.read"),
            ]}
            keeps={
              <>
                {t(hasRepository && dev ? "settings.keepsOthers" : "settings.keeps")}
                {onlyHere && <> {t("settings.downloadFirst")}</>}
              </>
            }
            again={keys.length > 0 ? t("settings.again") : undefined}
            onDelete={async () => {
              // Already gone (another tab): deleted all the same.
              await deleteProject(project.id).catch((error: unknown) => {
                if ((error as { status?: number }).status !== 404) {
                  throw error;
                }
              });
              write(project.id, () => undefined);
              await navigate(homeLink());
            }}
          />
        </div>
      </section>
    </>
  );
  const tabs: PageTab<ProjectSettingsTab>[] = [
    { value: "general", label: t("settings.tabs.general"), content: general },
    { value: "editor", label: t("settings.tabs.editor"), content: <EditorDefaults /> },
    {
      value: "repository",
      label: t("settings.tabs.repository"),
      content: <RepositorySection project={project} />,
    },
    // The code the tool wrote in the project, brought up to date: a tab of its own (RG-4).
    {
      value: "update",
      label: t("settings.tabs.update"),
      content: <ToolCodeSection project={project} />,
    },
  ];
  return <PageTabs label={t("settings.tabs.label")} value={tab} onChange={onTab} tabs={tabs} />;
}

/** The tags as their field holds them, separated by commas: each trimmed, none empty. */
const tagsOf = (value: string) =>
  value
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");

/** The tags of the projects other than `own`, each once whatever its case, by name. */
function otherTagsOf(projects: Project[], own: string) {
  const seen = new Map<string, string>();
  for (const project of projects) {
    if (project.id === own) continue;
    for (const tag of project.tags) {
      if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
  }
  return [...seen.values()].toSorted((a, b) => a.localeCompare(b));
}

/** The value of the list of groups that stands for a group to name. */
const NEW_GROUP = "\u0000new";

/** The groups the projects are filed in on the home page, by name. */
function projectGroupsOf(projects: Project[]) {
  return [...new Set(projects.flatMap((project) => project.group ?? []))].toSorted((a, b) =>
    a.localeCompare(b),
  );
}

/**
 * The general settings of a project: its name, its icon and its colour; what its card on the home
 * page says of it, a description, tags, and the group it is filed in.
 */
function NameSection({ project, write }: { project: Project; write: Write }) {
  const { t } = useTranslation(["projects", "common"]);
  const id = useId();
  const projects = useListProjects();
  const [name, setName] = useState(project.name);
  const [look, setLook] = useState({ icon: project.icon, color: project.color });
  const [description, setDescription] = useState(project.description);
  const [tags, setTags] = useState(project.tags.join(", "));
  const [group, setGroup] = useState(project.group ?? "");
  // The list holds the groups there are; « New group » opens a field to name another.
  const [naming, setNaming] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const chosen = tagsOf(tags);
  const suggestions = otherTagsOf(projects.data?.projects ?? [], project.id);
  // The group of this project stays in the list when no other project holds it.
  const groups = projectGroupsOf([...(projects.data?.projects ?? []), project]);
  const changed =
    name !== project.name ||
    look.icon !== project.icon ||
    look.color !== project.color ||
    description.trim() !== project.description ||
    tagsOf(tags).join("\u0000") !== project.tags.join("\u0000") ||
    (groupOf(group)?.trim() ?? null) !== project.group;
  const typed = (set: (value: string) => void) => (value: string) => {
    set(value);
    setSaved(false);
  };
  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setFailure(undefined);
        setSaved(false);
        const parsed = renameProjectSchema.safeParse({
          name,
          ...look,
          description,
          tags: tagsOf(tags),
          group: groupOf(group),
        });
        if (!parsed.success) {
          const refused = fieldErrors(parsed.error.issues, ([first]) => String(first));
          setErrors(refused);
          if (refused.name !== undefined) {
            field.current?.focus();
          }
          return;
        }
        setErrors({});
        setSending(true);
        try {
          const renamed = await renameProject(project.id, parsed.data);
          write(project.id, (current) => ({
            ...current,
            name: renamed.name,
            icon: renamed.icon,
            color: renamed.color,
            description: renamed.description,
            tags: renamed.tags,
            group: renamed.group,
          }));
          // What was saved, as it was saved: trimmed.
          setDescription(renamed.description);
          setTags(renamed.tags.join(", "));
          setGroup(renamed.group ?? "");
          setNaming(false);
          setSaved(true);
        } catch (failed) {
          setFailure(refusalOf(failed as Error & { status?: number }));
        } finally {
          setSending(false);
        }
      }}
    >
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("common:words.project")}
      </h2>
      <div className="grid gap-4 @lg/page:grid-cols-2">
        <Field data-invalid={errors.name !== undefined}>
          <FieldLabel htmlFor={`${id}-name`}>{t("common:fields.name")}</FieldLabel>
          <Input
            ref={field}
            id={`${id}-name`}
            value={name}
            autoComplete="off"
            aria-invalid={errors.name !== undefined}
            onChange={(event) => typed(setName)(event.target.value)}
          />
          {errors.name !== undefined && <FieldError errors={[{ message: errors.name }]} />}
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t("settings.slug")}</span>
          <code className="py-1 font-mono text-sm">{project.slug}</code>
          <p className="text-sm text-muted-foreground">{t("settings.slugHint")}</p>
        </div>
      </div>
      <AppearanceFields
        of="project"
        icon={look.icon}
        color={look.color}
        onChange={(value) => {
          setLook(value);
          setSaved(false);
        }}
      />
      <Field data-invalid={errors.description !== undefined}>
        <FieldLabel htmlFor={`${id}-description`}>{t("common:fields.description")}</FieldLabel>
        <Textarea
          id={`${id}-description`}
          value={description}
          rows={2}
          maxLength={PROJECT_DESCRIPTION_MAX}
          placeholder={t("settings.descriptionPlaceholder")}
          aria-invalid={errors.description !== undefined}
          aria-describedby={`${id}-description-help`}
          onChange={(event) => typed(setDescription)(event.target.value)}
        />
        <FieldDescription id={`${id}-description-help`}>
          {t("settings.descriptionHint")}
        </FieldDescription>
        {errors.description !== undefined && (
          <FieldError errors={[{ message: errors.description }]} />
        )}
      </Field>
      <div className="grid gap-4 @lg/page:grid-cols-2">
        <Field data-invalid={errors.tags !== undefined}>
          <FieldLabel htmlFor={`${id}-tags`}>{t("settings.tags")}</FieldLabel>
          <Input
            id={`${id}-tags`}
            value={tags}
            autoComplete="off"
            placeholder="client, e-commerce"
            aria-invalid={errors.tags !== undefined}
            aria-describedby={`${id}-tags-help`}
            onChange={(event) => typed(setTags)(event.target.value)}
          />
          <FieldDescription id={`${id}-tags-help`}>
            {t("settings.tagsHint", { max: MAX_PROJECT_TAGS })}
          </FieldDescription>
          {suggestions.length > 0 && (
            <div
              role="group"
              aria-label={t("settings.tagSuggestions")}
              className="flex flex-wrap items-center gap-1.5"
            >
              {suggestions.map((tag) => (
                <ToggleChip
                  key={tag}
                  pressed={chosen.some((own) => own.toLowerCase() === tag.toLowerCase())}
                  onPressedChange={(pressed) =>
                    typed(setTags)(
                      (pressed
                        ? [...chosen, tag]
                        : chosen.filter((own) => own.toLowerCase() !== tag.toLowerCase())
                      ).join(", "),
                    )
                  }
                >
                  {tag}
                </ToggleChip>
              ))}
            </div>
          )}
          {errors.tags !== undefined && <FieldError errors={[{ message: errors.tags }]} />}
        </Field>
        <Field data-invalid={errors.group !== undefined}>
          <FieldLabel htmlFor={`${id}-group`}>{t("common:fields.group")}</FieldLabel>
          <Select
            id={`${id}-group`}
            value={naming ? NEW_GROUP : group}
            aria-invalid={errors.group !== undefined}
            aria-describedby={`${id}-group-help`}
            onChange={(event) => {
              const next = event.target.value;
              setSaved(false);
              setNaming(next === NEW_GROUP);
              setGroup(next === NEW_GROUP ? "" : next);
            }}
          >
            <option value="">{t("settings.noGroup")}</option>
            {groups.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value={NEW_GROUP}>{t("settings.newGroup")}</option>
          </Select>
          {naming && (
            <Input
              aria-label={t("settings.newGroupName")}
              value={group}
              autoComplete="off"
              // The field was opened to be typed in.
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              aria-invalid={errors.group !== undefined}
              aria-describedby={`${id}-group-help`}
              onChange={(event) => typed(setGroup)(event.target.value)}
            />
          )}
          <FieldDescription id={`${id}-group-help`}>{t("settings.groupHint")}</FieldDescription>
          {errors.group !== undefined && <FieldError errors={[{ message: errors.group }]} />}
        </Field>
      </div>
      <FormError message={failure} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <p role="status" className="text-sm text-muted-foreground">
          {saved ? t("common:saved") : ""}
        </p>
        <Button type="submit" variant="outline" disabled={sending || !changed}>
          {t("common:actions.save")}
        </Button>
      </div>
    </form>
  );
}

/** What a field of a group says: a name, or none when it is left empty. */
const groupOf = (value: string) => (value.trim() === "" ? null : value);
