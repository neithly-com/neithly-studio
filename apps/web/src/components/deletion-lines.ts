import type { TFunction } from "i18next";

import type { DeletionLine } from "#src/components/confirm-deletion";

type T = TFunction<"projects">;

/** What deleting a project says, in the groups of `ConfirmDeletion`. */
export function projectDeletionLines(
  t: T,
  project: {
    environments: readonly { name: string }[];
    applications: readonly { name: string }[];
  },
  facts: {
    hasRepository: boolean;
    remoteUrl: string | undefined;
    onlyHere: boolean;
    dev: { name: string } | undefined;
    keys: number;
  },
) {
  const names = (list: readonly { name: string }[]) => list.map((item) => item.name).join(", ");
  const { hasRepository, dev } = facts;
  const deletes: DeletionLine[] = hasRepository
    ? [
        facts.remoteUrl !== undefined
          ? {
              name: t("settings.deletes.copy.name", { url: facts.remoteUrl }),
              note: t("settings.deletes.copy.note", { url: facts.remoteUrl }),
            }
          : facts.onlyHere
            ? {
                name: t("settings.deletes.onlyRepository.name"),
                note: t("settings.deletes.onlyRepository.note"),
              }
            : {
                name: t("settings.deletes.repository.name"),
                note: t("settings.deletes.repository.note"),
              },
        { name: t("settings.deletes.drafts.name") },
        ...(dev
          ? [
              {
                name: t("settings.deletes.dev.name", { name: dev.name }),
                note: t("settings.deletes.dev.note", { name: dev.name }),
              },
            ]
          : []),
      ]
    : [];
  const forgets: DeletionLine[] = [
    ...(project.environments.length > 0
      ? [
          {
            name: t("settings.forgets.environments.name", { count: project.environments.length }),
            note: t("settings.forgets.environments.note", { names: names(project.environments) }),
          },
        ]
      : []),
    ...(facts.keys > 0 ? [{ name: t("settings.forgets.keys.name", { count: facts.keys }) }] : []),
    ...(project.applications.length > 0
      ? [
          {
            name: t("settings.forgets.applications.name", { count: project.applications.length }),
            note: t("settings.forgets.applications.note", { names: names(project.applications) }),
          },
        ]
      : []),
    { name: t("settings.forgets.read.name"), note: t("settings.forgets.read.note") },
  ];
  const others = hasRepository && dev !== undefined;
  const kept = others
    ? { name: t("settings.keepsOthers.name"), note: t("settings.keepsOthers.note") }
    : { name: t("settings.keeps.name"), note: t("settings.keeps.note") };
  return {
    deletes,
    forgets,
    // Where the repository only lives in the tool, said once under what stays.
    keeps: facts.onlyHere
      ? { ...kept, note: `${kept.note ?? ""} ${t("settings.downloadFirst")}`.trim() }
      : kept,
  };
}

/** What deleting an application says. */
export function applicationDeletionLines(
  t: T,
  facts: { environments: readonly { name: string }[]; keys: number; upcoming: boolean },
) {
  return {
    forgets: [
      ...(facts.environments.length > 0
        ? [
            {
              name: t("applications.forgets.addresses.name", { count: facts.environments.length }),
              note: t("applications.forgets.addresses.note", {
                names: facts.environments.map((environment) => environment.name).join(", "),
              }),
            },
          ]
        : []),
      ...(facts.keys > 0
        ? [{ name: t("applications.forgets.keys.name", { count: facts.keys }) }]
        : []),
      { name: t("applications.forgets.read.name"), note: t("applications.forgets.read.note") },
    ],
    keeps: facts.upcoming
      ? {
          name: t("applications.keepsUpcoming.name"),
          note: t("applications.keepsUpcoming.note"),
        }
      : { name: t("applications.keeps.name"), note: t("applications.keeps.note") },
  };
}
