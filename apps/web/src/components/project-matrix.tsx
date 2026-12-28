import { useQueries } from "@tanstack/react-query";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";

import {
  getReadEnvironmentHealthQueryOptions,
  useGetRepository,
  useReadCommitDates,
} from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { EnvironmentCell, type Health, NO_HEALTH } from "#src/components/project-matrix-cell";
import { ApplicationHead, EnvironmentHead } from "#src/components/project-matrix-heads";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { byGroup } from "#src/lib/application-groups";
import { useFrameworkOf } from "#src/lib/applications-read";
import { defaultEnvironmentOf } from "#src/lib/environment";
import { placeOf } from "#src/lib/links";
import { POLL_MS } from "#src/lib/polling";

export type { Health };

/** The health of each environment of a project, read at the pace of the sidebar. */
export function useHealths(project: Project): Health[] {
  return useQueries({
    queries: project.environments.map((environment) =>
      getReadEnvironmentHealthQueryOptions(project.id, environment.id, {
        query: { retry: false, refetchInterval: POLL_MS.environment },
      }),
    ),
    combine: (results) => results.map((result) => ({ data: result.data, failed: result.isError })),
  });
}

/**
 * The view of a project: its applications (rows, in the order declared) by its environments
 * (columns), each cell how that application does there; then the applications as the repository
 * has them. On a phone, one card per application.
 */
export function ProjectMatrix({ project }: { project: Project }) {
  const { t } = useTranslation(["projects", "common"]);
  const healths = useHealths(project);
  const frameworkOf = useFrameworkOf(project.id);
  // Where the settings of an application open: its page in the environment the project lands on.
  const landing = defaultEnvironmentOf(project);
  const home = landing ? placeOf(project, landing) : undefined;
  const repository = useGetRepository(project.id, {
    query: { retry: false, staleTime: 60_000 },
  }).data;
  const remote = repository?.remote;
  // When the commit each environment runs was made: the date of its last update (VP-1). A commit
  // the repository lacks has none, and shows alone.
  const commits = [
    ...new Set(
      healths.flatMap(
        (health) =>
          health.data?.applications.flatMap((application) => application.commit ?? []) ?? [],
      ),
    ),
  ]
    .toSorted()
    .slice(0, 20);
  const dates = useReadCommitDates(
    project.id,
    { shas: commits.join(",") },
    {
      query: {
        enabled: commits.length > 0 && repository?.createdAt != null,
        retry: false,
        staleTime: Infinity,
      },
    },
  ).data?.dates;
  // Those on their own, then each group under its name: in the table and in the cards.
  const groups = byGroup(project.applications);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="matrix" className="flex flex-col gap-3">
        <h2 id="matrix" className="text-base font-semibold">
          {t("matrix.title")}
        </h2>
        {project.environments.length === 0 ? null : (
          <>
            {/* Hidden on a phone, where the cards below take over. */}
            <div className="hidden min-w-0 @2xl/page:block">
              <TableFrame
                label={t("matrix.title")}
                room="content"
                firstWidth="12rem"
                nextLabel={t("matrix.next")}
              >
                <thead>
                  <tr>
                    <HeadCell frozen className="align-middle text-xs font-medium">
                      {t("matrix.application")}
                    </HeadCell>
                    {project.environments.map((environment, index) => (
                      <HeadCell
                        key={environment.id}
                        // Its width holds an address on one line: past a few environments, the
                        // table scrolls rather than squeezing. On a touch screen, room above for
                        // the target of 44 px of its gear.
                        width="16rem"
                        className="border-l align-top text-foreground pointer-coarse:pt-4"
                      >
                        <EnvironmentHead
                          project={project}
                          environment={environment}
                          health={healths[index] ?? NO_HEALTH}
                        />
                      </HeadCell>
                    ))}
                  </tr>
                </thead>
                {/* One body: the frame draws the bottom line, so only the very last row draws none. */}
                <tbody>
                  {groups.map(({ group, applications }) => (
                    <Fragment key={group ?? ""}>
                      {group !== null && (
                        <tr>
                          <HeadCell
                            scope="colgroup"
                            colSpan={project.environments.length + 1}
                            className="bg-muted/40 py-1.5 align-middle text-xs font-medium"
                          >
                            {group}
                          </HeadCell>
                        </tr>
                      )}
                      {applications.map((application) => (
                        <tr key={application.id}>
                          <RowHead className="py-3 align-top">
                            <ApplicationHead
                              application={application}
                              framework={frameworkOf(application.id)}
                              home={home}
                            />
                          </RowHead>
                          {project.environments.map((environment, index) => (
                            <Cell
                              key={environment.id}
                              className={`py-3 align-top ${index > 0 ? "border-l" : ""}`}
                            >
                              <EnvironmentCell
                                project={project}
                                environment={environment}
                                application={application}
                                health={healths[index] ?? NO_HEALTH}
                                remote={remote}
                                dates={dates}
                              />
                            </Cell>
                          ))}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </TableFrame>
            </div>
            {/* A phone: one card per application, one line per environment. */}
            <ul className="flex flex-col gap-3 @2xl/page:hidden">
              {groups.flatMap(({ group, applications }) => [
                ...(group === null
                  ? []
                  : [
                      <li
                        key={`group:${group}`}
                        aria-hidden
                        className="-mb-1 px-1 text-xs font-medium text-muted-foreground"
                      >
                        {group}
                      </li>,
                    ]),
                ...applications.map((application) => (
                  <li
                    key={application.id}
                    className="flex flex-col gap-3 rounded-xl border bg-card p-3"
                  >
                    <ApplicationHead
                      application={application}
                      framework={frameworkOf(application.id)}
                      home={home}
                    />
                    <ul className="flex flex-col divide-y">
                      {project.environments.map((environment, index) => (
                        <li
                          key={environment.id}
                          className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0"
                        >
                          <span className="text-xs font-medium text-muted-foreground">
                            {environment.name}
                          </span>
                          <EnvironmentCell
                            project={project}
                            environment={environment}
                            application={application}
                            health={healths[index] ?? NO_HEALTH}
                            remote={remote}
                            dates={dates}
                          />
                        </li>
                      ))}
                    </ul>
                  </li>
                )),
              ])}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
