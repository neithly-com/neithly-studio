import { renameApplicationSchema } from "@repo/schemas";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { renameApplication } from "#src/api/generated/api";
import type { Application, Project } from "#src/api/generated/api.schemas";
import { ApplicationRemoval, FolderState, removalOf } from "#src/components/application-removal";
import { formContent } from "#src/components/page-frame";
import { refusalOf, useWriteProject } from "#src/components/project-writes";
import { Combobox } from "#src/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { FAMILY_LABELS } from "#src/lib/application-family";
import { useApplicationsRead } from "#src/lib/applications-read";
import { projectLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** A group is chosen among those the project has, or none: the select's value for none. */
const NONE = "";
/** The select's value for « New group… », which opens a field to name another. */
const NEW_GROUP = "\u0000new";

/**
 * The settings of one application (VP-4): its name and its group, each saved as it is left. The
 * folder, its type and what it serves are read from the code, so they are said and not editable.
 * A group is chosen among those the project has, or made here; its removal, in two steps, is in a
 * zone of its own: the folder goes first, then the application.
 */
export function ApplicationSettings({
  project,
  application,
}: {
  project: Project;
  application: Application;
}) {
  const { t } = useTranslation(["application", "common"]);
  const id = useId();
  const canWrite = useCanWrite();
  const write = useWriteProject();
  const navigate = useNavigate();
  const read = useApplicationsRead(project.id).data;
  const { deletable, workBranch } = removalOf(application, read);
  // The group being named: the field is open until it is saved or the choice changes.
  const [naming, setNaming] = useState<string>();
  const [name, setName] = useState(application.name);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const groups = [
    ...new Set(project.applications.flatMap((candidate) => candidate.group ?? [])),
  ].toSorted((a, b) => a.localeCompare(b));

  const save = async (change: { name: string; group: string | null }) => {
    setError(undefined);
    setSaved(false);
    try {
      const renamed = await renameApplication(project.id, application.id, change);
      write(project.id, (current) => ({
        ...current,
        applications: current.applications.map((candidate) =>
          candidate.id === renamed.id ? renamed : candidate,
        ),
      }));
      setSaved(true);
      return true;
    } catch (failed) {
      setError(refusalOf(failed));
      return false;
    }
  };

  const commitName = async () => {
    const parsed = renameApplicationSchema.shape.name.safeParse(name);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    if (parsed.data === application.name) {
      setName(application.name);
      setError(undefined);
      return;
    }
    if (await save({ name: parsed.data, group: application.group ?? null })) {
      setName(parsed.data);
    }
  };

  const commitGroup = async () => {
    const group = naming?.trim();
    if (group === undefined) {
      return;
    }
    if (group === "" || group === (application.group ?? "")) {
      setNaming(undefined);
      return;
    }
    if (await save({ name: application.name, group })) {
      setNaming(undefined);
    }
  };

  return (
    <section aria-labelledby={`${id}-title`} className={cn(formContent, "flex flex-col gap-4")}>
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("settings.title")}
      </h2>
      <Field data-invalid={error !== undefined}>
        <FieldLabel htmlFor={`${id}-name`}>{t("common:fields.name")}</FieldLabel>
        <Input
          id={`${id}-name`}
          value={name}
          disabled={!canWrite}
          autoComplete="off"
          aria-invalid={error !== undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError(undefined);
            setSaved(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void commitName();
            } else if (event.key === "Escape") {
              setName(application.name);
              setError(undefined);
            }
          }}
          onBlur={() => void commitName()}
        />
        {error !== undefined && <FieldError>{error}</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-group`}>{t("common:fields.group")}</FieldLabel>
        <Combobox
          id={`${id}-group`}
          value={naming === undefined ? (application.group ?? NONE) : NEW_GROUP}
          disabled={!canWrite}
          options={[
            { value: NONE, label: t("common:noGroup") },
            ...groups.map((group) => ({ value: group })),
            { value: NEW_GROUP, label: t("settings.newGroup") },
          ]}
          onValueChange={(next) => {
            if (next === NEW_GROUP) {
              setNaming("");
              return;
            }
            setNaming(undefined);
            void save({
              name: application.name,
              group: next === NONE ? null : next,
            });
          }}
        />
        {naming !== undefined && (
          <Input
            aria-label={t("settings.newGroupName")}
            value={naming}
            autoComplete="off"
            // The field was opened to be typed in.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            onChange={(event) => setNaming(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void commitGroup();
              } else if (event.key === "Escape") {
                setNaming(undefined);
              }
            }}
            onBlur={() => void commitGroup()}
          />
        )}
        {canWrite && <FieldDescription>{t("settings.groupHint")}</FieldDescription>}
      </Field>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t("common:fields.folder")}</dt>
        <dd>
          <span className="font-mono">apps/{application.slug}</span>
          <FolderState application={application} read={read} />
        </dd>
        <dt className="text-muted-foreground">{t("common:fields.type")}</dt>
        <dd>{FAMILY_LABELS[application.type]}</dd>
      </dl>
      <p className="text-sm text-muted-foreground" role="status">
        {saved ? t("common:saved") : ""}
      </p>
      {canWrite && (deletable || workBranch !== null) && (
        <section
          aria-labelledby={`${id}-danger`}
          className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4"
        >
          <h3 id={`${id}-danger`} className="text-base font-semibold">
            {t("settings.danger")}
          </h3>
          <p className="text-sm">{t("settings.dangerHint")}</p>
          <div>
            <ApplicationRemoval
              project={project}
              application={application}
              read={read}
              write={write}
              onDeleted={() => void navigate(projectLink(project.slug))}
            />
          </div>
        </section>
      )}
    </section>
  );
}
