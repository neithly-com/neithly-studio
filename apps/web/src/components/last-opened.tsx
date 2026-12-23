import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListProjectsQueryKey,
  getReadSessionQueryOptions,
  recordProjectOpened,
} from "#src/api/generated/api";
import type { Project, Projects } from "#src/api/generated/api.schemas";
import { Time } from "#src/components/time";
import { usePreference } from "#src/lib/preferences";
import { useNow } from "#src/lib/time";

/** A page of a project says it is open again only after this long. */
const SAID_AGAIN_AFTER = 60_000;

/** When each project was last said open, per cache: several parts of one page ask at once. */
const said = new WeakMap<QueryClient, Map<string, number>>();

/** The account of the session `SessionGate` keeps, never asked for here (see `useCanWrite`). */
const useViewer = () =>
  useQuery(getReadSessionQueryOptions({ query: { enabled: false } })).data?.account;

/** Tells the tool the viewer opened this project, and shows it in the list at once. */
export function useRecordOpened(projectId: string | undefined) {
  const queryClient = useQueryClient();
  const viewer = useViewer();
  const id = viewer?.id;
  const name = viewer?.name;
  useEffect(() => {
    if (projectId === undefined) return;
    const times = said.get(queryClient) ?? new Map<string, number>();
    said.set(queryClient, times);
    if (Date.now() - (times.get(projectId) ?? 0) < SAID_AGAIN_AFTER) return;
    times.set(projectId, Date.now());
    // A card that misses one opening is not worth a notice.
    recordProjectOpened(projectId).then(
      () => {
        const lastOpened = {
          at: new Date().toISOString(),
          by: id === undefined || name === undefined ? null : { id, name },
        };
        queryClient.setQueryData<Projects>(
          getListProjectsQueryKey(),
          (list) =>
            list && {
              projects: list.projects.map((project) =>
                project.id === projectId ? { ...project, lastOpened } : project,
              ),
            },
        );
      },
      () => times.delete(projectId),
    );
  }, [queryClient, projectId, id, name]);
}

/** Each sentence of a last opening, whole: with no name, by the viewer, by someone else. */
const SENTENCES = {
  card: {
    justNow: ["card.justOpened", "card.justOpenedByYou", "card.justOpenedBy"],
    ago: ["card.openedAgo", "card.openedAgoByYou", "card.openedAgoBy"],
    on: ["card.openedOn", "card.openedOnByYou", "card.openedOnBy"],
  },
  list: {
    justNow: ["list.justNow", "list.justNowByYou", "list.justNowBy"],
    ago: ["list.lastAt", "list.openedByYou", "list.openedBy"],
    on: ["list.lastAt", "list.openedByYou", "list.openedBy"],
  },
} as const;

/**
 * When a project was last opened and by whom: « Ouvert il y a 2 heures par vous » on its card,
 * without « Ouvert » in the column of the list that says it.
 */
export function LastOpened({
  opened,
  place,
}: {
  opened: NonNullable<Project["lastOpened"]>;
  place: keyof typeof SENTENCES;
}) {
  const { t } = useTranslation("projects");
  const dates = usePreference((preferences) => preferences.dates);
  const viewer = useViewer();
  const now = useNow();
  const who = opened.by === null ? 0 : opened.by.id === viewer?.id ? 1 : 2;
  const values = { name: opened.by?.name };
  // The clock of the page may still be a few seconds behind: « dans 3 secondes », or
  // « maintenant », which beside « Ouvert » would read as open now.
  if (dates === "relative" && now - Date.parse(opened.at) < 60_000) {
    return t(SENTENCES[place].justNow[who], values);
  }
  const key = SENTENCES[place][dates === "relative" ? "ago" : "on"][who];
  return (
    <Trans
      t={t}
      i18nKey={key}
      values={values}
      // A name is what a person typed: never read as a tag of the sentence.
      tOptions={{ interpolation: { escapeValue: true } }}
      shouldUnescape
      components={{ date: <Time value={opened.at} /> }}
    />
  );
}
