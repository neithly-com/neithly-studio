import { createFileRoute, Link } from "@tanstack/react-router";
import {
  FolderLock,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Rocket,
  Tag,
  Workflow,
} from "lucide-react";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { useListProjects } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { ListHead, SearchField } from "#src/components/list-head";
import { QueryState, StaleNotice, toolFailed } from "#src/components/load-state";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { ProjectCard, ProjectRow } from "#src/components/project-card";
import { buttonVariants } from "#src/components/ui/button";
import { Combobox } from "#src/components/ui/combobox";
import { Segmented } from "#src/components/ui/segmented";
import { sentenceLink } from "#src/components/ui/text-link";
import { ToggleChip } from "#src/components/ui/toggle-chip";
import { shownLanguage } from "#src/i18n/i18n";
import { formatCount } from "#src/lib/format";
import { newProjectLink } from "#src/lib/links";
import { setPreferences, usePreference } from "#src/lib/preferences";
import { useCanCreateProjects } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** The filters of the home page, in its address: a link or a reload keeps them. */
const search = z.object({
  q: z.string().optional().catch(undefined),
  tags: z.array(z.string()).optional().catch(undefined),
  group: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: search,
  component: ProjectsPage,
});

function ProjectsPage() {
  const { t } = useTranslation(["projects", "common"]);
  const projects = useListProjects();
  const canCreate = useCanCreateProjects();
  return (
    <>
      <PageTitle parts={[t("common:nav.projects")]} />
      {/* Its main action is right of its search (docs/dev/interface.md), not up here. */}
      <PageHeader crumbs={[{ label: t("common:nav.projects") }]} />
      <PageBody>
        {/* With projects, the head of the list holds it, with the search. */}
        {!projects.data?.projects.length && <PageHeading>{t("common:nav.projects")}</PageHeading>}
        <StaleNotice query={projects} why={toolFailed()}>
          {t("common:stale.projects")}
        </StaleNotice>
        {/* The height of a card while it loads. */}
        <div className={cn("min-w-0", projects.isPending && "min-h-40")}>
          <QueryState
            query={projects}
            loading={t("common:loading.projects")}
            error={t("common:failed.projects")}
          >
            {(data) =>
              data.projects.length === 0 ? (
                canCreate ? (
                  <FirstLaunch />
                ) : (
                  <NoneGiven />
                )
              ) : (
                <ProjectList projects={data.projects} />
              )
            }
          </QueryState>
        </div>
      </PageBody>
    </>
  );
}

/** The steps of a first project, before there is one (F-projets, « Premier lancement »). */
const STEPS = [
  { icon: FolderPlus, name: "create" },
  { icon: Workflow, name: "draw" },
  { icon: Rocket, name: "deploy" },
] as const;

function FirstLaunch() {
  const { t } = useTranslation("projects");
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="mx-auto flex max-w-[34rem] flex-col items-center gap-5 py-10 text-center text-balance"
    >
      <h2 id={heading} className="text-base font-semibold">
        {t("home.first")}
      </h2>
      <ol className="grid w-full gap-4 sm:grid-cols-3">
        {STEPS.map(({ icon: Icon, name }, index) => (
          <li key={name} className="flex flex-col items-center gap-2 text-sm">
            <span
              aria-hidden
              className="grid size-16 place-items-center rounded-[14px] bg-primary/10 text-primary"
            >
              <Icon className="size-7" />
            </span>
            <span>
              {/* The list says its order to a screen reader. */}
              <span aria-hidden className="font-mono text-muted-foreground">
                {index + 1}
              </span>{" "}
              {t(`home.steps.${name}`)}
            </span>
          </li>
        ))}
      </ol>
      <Link {...newProjectLink()} className={buttonVariants()}>
        <Plus aria-hidden /> {t("home.create")}
      </Link>
    </section>
  );
}

/** Someone no admin gave a project to yet (ADR 0066): who to ask, and nothing they cannot do. */
function NoneGiven() {
  const { t } = useTranslation("projects");
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-5 py-14 text-center text-balance"
    >
      <FolderLock aria-hidden className="size-7 text-muted-foreground" />
      <h2 id={heading} className="text-base font-semibold">
        {t("home.noneGiven")}
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">{t("home.noneGivenHint")}</p>
    </section>
  );
}

/** Without its accents and its case: « Église » is found by « eglise ». */
function plain(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Each word of the search in its name, what it is for, its tags or its group. */
function matches(project: Project, words: string[]) {
  const haystack = plain(
    [project.name, project.description, ...project.tags, project.group ?? ""].join(" "),
  );
  return words.every((word) => haystack.includes(word));
}

function sorted(values: Iterable<string>) {
  return [...values].toSorted((a, b) => a.localeCompare(b, shownLanguage()));
}

/** The tags of the projects, each once whatever its case, as the first project gives it. */
function tagsOf(projects: Project[]) {
  const tags = new Map<string, string>();
  for (const tag of projects.flatMap((project) => project.tags)) {
    if (!tags.has(plain(tag))) {
      tags.set(plain(tag), tag);
    }
  }
  return sorted(tags.values());
}

const sameTag = (a: string, b: string) => plain(a) === plain(b);

/**
 * The projects, found by a search, their tags and their group; filed by group under a heading of
 * each when one has a group, those with none last.
 */
function ProjectList({ projects }: { projects: Project[] }) {
  const { t } = useTranslation(["projects", "common"]);
  const id = useId();
  const canCreate = useCanCreateProjects();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  // What is typed, at once: the address follows it.
  const [query, setQuery] = useState(filters.q ?? "");
  const chosen = filters.tags ?? [];
  const tags = tagsOf(projects);
  const groups = sorted(new Set(projects.flatMap((project) => project.group ?? [])));
  const group =
    filters.group !== undefined && groups.includes(filters.group) ? filters.group : undefined;
  const view = usePreference((preferences) => preferences.projectsView);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = projects.filter(
    (project) =>
      matches(project, words) &&
      chosen.every((tag) => project.tags.some((own) => sameTag(own, tag))) &&
      (group === undefined || project.group === group),
  );

  const filter = (change: z.infer<typeof search>) =>
    void navigate({ search: (previous) => ({ ...previous, ...change }), replace: true });
  const toggleTag = (tag: string, pressed: boolean) => {
    const next = pressed ? [...chosen, tag] : chosen.filter((other) => !sameTag(other, tag));
    filter({ tags: next.length > 0 ? next : undefined });
  };
  const clear = () => {
    setQuery("");
    void navigate({ search: {}, replace: true });
  };

  // Filed by group once one has a group: each under its heading, those with none last.
  const sections =
    groups.length === 0
      ? undefined
      : [...groups, null]
          .map((name) => ({
            name,
            projects: shown.filter((project) => project.group === name),
          }))
          .filter((section) => section.projects.length > 0);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ListHead
        title={t("common:nav.projects")}
        search={
          <SearchField
            label={t("home.search")}
            value={query}
            onChange={(value) => {
              setQuery(value);
              filter({ q: value === "" ? undefined : value });
            }}
          />
        }
        aside={
          <>
            <Segmented
              label={t("home.view")}
              value={view}
              size="sm"
              options={[
                { value: "cards", label: t("home.viewCards"), icon: <LayoutGrid aria-hidden /> },
                { value: "list", label: t("home.viewList"), icon: <List aria-hidden /> },
              ]}
              onChange={(next) => setPreferences({ projectsView: next })}
            />
            {canCreate && (
              <Link {...newProjectLink()} className={buttonVariants()}>
                <Plus aria-hidden /> {t("common:actions.newProject")}
              </Link>
            )}
          </>
        }
        filters={
          tags.length > 0 || groups.length > 0 ? (
            <>
              {tags.length > 0 && (
                <div
                  role="group"
                  aria-label={t("home.filterByTag")}
                  className="flex min-w-0 flex-wrap items-center gap-1.5"
                >
                  <Tag aria-hidden className="size-3.5 text-muted-foreground" />
                  {tags.map((tag) => (
                    <ToggleChip
                      key={tag}
                      pressed={chosen.some((other) => sameTag(other, tag))}
                      onPressedChange={(pressed) => toggleTag(tag, pressed)}
                    >
                      {tag}
                    </ToggleChip>
                  ))}
                </div>
              )}
              {groups.length > 0 && (
                <div className="flex items-center gap-2">
                  <label htmlFor={`${id}-group`} className="text-sm text-muted-foreground">
                    {t("common:fields.group")}
                  </label>
                  <Combobox
                    id={`${id}-group`}
                    value={group ?? ""}
                    options={[
                      { value: "", label: t("home.allGroups") },
                      ...groups.map((name) => ({ value: name })),
                    ]}
                    onValueChange={(next) => filter({ group: next === "" ? undefined : next })}
                  />
                </div>
              )}
            </>
          ) : undefined
        }
      />
      {shown.length === 0 ? (
        <p className="text-muted-foreground">
          <Trans
            t={t}
            i18nKey="home.noMatch"
            components={{
              button: <button type="button" className={sentenceLink} onClick={clear} />,
            }}
          />
        </p>
      ) : sections === undefined ? (
        <CardGrid projects={shown} heading="h2" view={view} create={canCreate} />
      ) : (
        sections.map((section, index) => (
          <section
            key={section.name ?? ""}
            aria-label={
              section.name === null
                ? t("home.noGroupLabel")
                : t("common:groupNamed", { name: section.name })
            }
            className="flex min-w-0 flex-col gap-2"
          >
            <h2 className="flex items-baseline gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {section.name ?? t("common:noGroup")}
              <span className="font-mono font-medium tracking-normal">
                <span className="sr-only">, </span>
                {formatCount(section.projects.length)}
                <span className="sr-only">
                  {" "}
                  {t("home.projectsCounted", { count: section.projects.length })}
                </span>
              </span>
            </h2>
            <CardGrid
              projects={section.projects}
              heading="h3"
              view={view}
              create={canCreate && index === sections.length - 1}
            />
          </section>
        ))
      )}
    </div>
  );
}

/**
 * Cards of 20rem at least (300 px at the console's text of 15 px), as many as fit side by side:
 * three to a row on a laptop, one on a phone; a lone card keeps its width. The last grid of the
 * page ends with the place of the next project (`create`).
 */
function CardGrid({
  projects,
  heading,
  view,
  create = false,
}: {
  projects: Project[];
  heading: "h2" | "h3";
  view: "cards" | "list";
  create?: boolean;
}) {
  const { t } = useTranslation("projects");
  if (view === "list") {
    return (
      <ul className="flex min-w-0 flex-col divide-y rounded-xl border bg-card">
        {projects.map((project) => (
          <ProjectRow key={project.id} project={project} />
        ))}
        {create && (
          <li className="flex min-w-0">
            <Link
              {...newProjectLink()}
              className="flex flex-1 items-center justify-center gap-2 px-3 py-2.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus aria-hidden /> {t("home.create")}
            </Link>
          </li>
        )}
      </ul>
    );
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
      {projects.map((project) => (
        <ProjectCard key={project.id} project={project} heading={heading} />
      ))}
      {create && (
        <li className="flex min-h-40 min-w-0">
          <Link
            {...newProjectLink()}
            className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm font-medium text-muted-foreground transition-colors outline-none hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus aria-hidden className="size-5" />
            {t("home.create")}
          </Link>
        </li>
      )}
    </ul>
  );
}
