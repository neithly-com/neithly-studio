import { FolderPlus, FolderX } from "lucide-react";
import { type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { deleteApplication } from "#src/api/generated/api";
import type { Application, ApplicationsRead, Project } from "#src/api/generated/api.schemas";
import { ConfirmDeletion } from "#src/components/confirm-deletion";
import type { WriteProject } from "#src/components/project-writes";
import { RemoveApplication } from "#src/components/remove-application";
import { statusOf } from "#src/lib/api-error";
import { useIsAdmin } from "#src/lib/rights";

/**
 * How an application is taken out of the tool, from what the last read of `apps/*` says: its
 * folder gone (or no repository at all) it is deleted at once, in two steps; its folder still
 * there it is removed from the code first, as drafts of the branch the work is done on.
 */
export function removalOf(application: Application, read: ApplicationsRead | undefined) {
  const deletable = application.missingSince !== null || read?.problem === "no_repository";
  // Where a folder still there is deleted from: the branch the work is done on.
  const workBranch = read?.problem === null ? (read.devBranch ?? read.branch) : null;
  return { deletable, workBranch };
}

/** The environments that deploy an application, in their order. */
function deployedIn(project: Project, applicationId: string) {
  return project.environments.filter((environment) =>
    environment.deployments.some((deployment) => deployment.applicationId === applicationId),
  );
}

/**
 * Where an application stands against its folder: to come (its files wait to be committed), or
 * gone and why, as the last read says it. Nothing when its folder is there.
 */
export function FolderState({
  application,
  read,
}: {
  application: Application;
  read: ApplicationsRead | undefined;
}) {
  const { t } = useTranslation(["projects", "common"]);
  if (application.upcoming) {
    return (
      <span className="flex items-start gap-1.5 pb-1.5 text-xs text-muted-foreground">
        <FolderPlus aria-hidden className="mt-px size-3.5 shrink-0" />
        <span>{t("applications.upcoming")}</span>
      </span>
    );
  }
  if (application.missingSince === null) {
    return null;
  }
  const reason = read?.unrecognised.find((folder) => folder.folder === application.slug)?.reason;
  return (
    <span className="flex items-start gap-1.5 pb-1.5 text-xs text-status-waiting">
      <FolderX aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>
        {reason === undefined
          ? t(read?.devBranch ? "applications.folderGoneBoth" : "applications.folderGone", {
              folder: application.slug,
              branch: read?.branch ?? t("common:defaultBranch"),
              dev: read?.devBranch,
            })
          : t("applications.unrecognised", {
              reason: t(`applications.reason.${reason}`),
            })}
      </span>
    </span>
  );
}

/**
 * The button that takes an application out, or nothing while no read says how. After a deletion
 * `focusAfter` takes the focus when the page stays, `onDeleted` goes elsewhere when it does not.
 */
export function ApplicationRemoval({
  project,
  application,
  read,
  write,
  focusAfter,
  onDeleted,
}: {
  project: Project;
  application: Application;
  read: ApplicationsRead | undefined;
  write: WriteProject;
  focusAfter?: RefObject<HTMLElement | null>;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation("projects");
  const isAdmin = useIsAdmin();
  const { deletable, workBranch } = removalOf(application, read);
  const environments = deployedIn(project, application.id);
  const keys = environments.filter((environment) =>
    environment.deployments.some(
      (deployment) => deployment.applicationId === application.id && deployment.keySetAt !== null,
    ),
  );
  if (!deletable) {
    return workBranch === null ? null : (
      <RemoveApplication project={project} application={application} branch={workBranch} />
    );
  }
  if (!isAdmin && environments.some((environment) => environment.slug === "production")) {
    return <p className="text-sm text-muted-foreground">{t("applications.removalAdmin")}</p>;
  }
  return (
    <ConfirmDeletion
      kind="application"
      name={application.name}
      label={t("applications.delete")}
      triggerLabel={t("applications.deleteNamed", { name: application.name })}
      triggerVariant="ghost"
      focusAfter={focusAfter}
      forgets={[
        ...(environments.length > 0
          ? [
              {
                name: t("applications.forgets.addresses.name", {
                  count: environments.length,
                }),
                note: t("applications.forgets.addresses.note", {
                  names: environments.map((environment) => environment.name).join(", "),
                }),
              },
            ]
          : []),
        ...(keys.length > 0
          ? [
              {
                name: t("applications.forgets.keys.name", {
                  count: keys.length,
                }),
              },
            ]
          : []),
        {
          name: t("applications.forgets.read.name"),
          note: t("applications.forgets.read.note"),
        },
      ]}
      keeps={{
        name: t(
          application.upcoming ? "applications.keepsUpcoming.name" : "applications.keeps.name",
        ),
        note: t(
          application.upcoming ? "applications.keepsUpcoming.note" : "applications.keeps.note",
        ),
      }}
      again={keys.length > 0 ? t("applications.again") : undefined}
      onDelete={async () => {
        await deleteApplication(project.id, application.id).catch((failed: unknown) => {
          if (statusOf(failed) !== 404) {
            throw failed;
          }
        });
        write(project.id, (current) => ({
          ...current,
          applications: current.applications.filter((candidate) => candidate.id !== application.id),
          environments: current.environments.map((environment) => ({
            ...environment,
            deployments: environment.deployments.filter(
              (deployment) => deployment.applicationId !== application.id,
            ),
          })),
        }));
        onDeleted?.();
      }}
    />
  );
}
