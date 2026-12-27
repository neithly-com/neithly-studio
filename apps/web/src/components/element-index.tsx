import { KEPT_VERSION } from "@repo/element-index";
import { Link } from "@tanstack/react-router";
import { Archive, ChevronDown, CircleX, Hourglass, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useReadElementIndex } from "#src/api/generated/api";
import type { ElementIndex, Project } from "#src/api/generated/api.schemas";
import { BreakingActions, BreakingText, useBreaking } from "#src/components/breaking-version";
import { KIND_WORDS, TriggerChip } from "#src/components/element-heading";
import { QueryState } from "#src/components/load-state";
import { RunsAtRisk, riskOf } from "#src/components/problems/runs-at-risk";
import { repositoryRefusal } from "#src/components/repository-settings";
import { useEnvironmentReadings } from "#src/components/runs-left";
import { Button } from "#src/components/ui/button";
import { textLink } from "#src/components/ui/text-link";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { extensionLabel, listedAs } from "#src/lib/extensions/workflow-element";
import { projectEditorLink } from "#src/lib/links";
import { setElementsFolded, usePreference } from "#src/lib/preferences";
import { type Retiring, retiringOf } from "#src/lib/runs/retiring";
import { partsOf, saidText } from "#src/lib/ui/said";
import { cn } from "#src/lib/utils";

type Element = ElementIndex["elements"][number];

const ORDER = ["workflow", "event", "table", "function"] as const;
const PLURALS = wordsOf(ORDER, (kind) => i18n.t(`editor:elements.kinds.${kind}`));

const identityOf = (element: Element) =>
  element.kind === "event" || element.kind === "table" ? element.name : element.slug;
const labelOf = (element: Element) =>
  element.kind === "extension-workflow"
    ? extensionLabel(element.label)
    : element.kind === "workflow" || element.kind === "function"
      ? element.name
      : undefined;
const fileOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * The elements of a branch, as the execution server reads its code (ADR 0020), and what is wrong
 * with them: on the editor's home, each one a link to its file.
 */
export function ElementIndexPanel({
  project,
  branch,
  readOnly = false,
  onRetire,
}: {
  project: Project;
  branch: string;
  /** A protected branch: what is wrong is said, nothing is written. */
  readOnly?: boolean;
  /** « Retirer » a kept version: its file deleted, as a draft, with what declares it. */
  onRetire?: (path: string) => void;
}) {
  const { t } = useTranslation("editor");
  const index = useReadElementIndex(project.id, { branch }, { query: { staleTime: 30_000 } });
  return (
    <section aria-labelledby="elements-title" className="flex flex-col gap-3">
      <h2 id="elements-title" className="text-sm font-semibold">
        {t("elements.title")}
      </h2>
      <QueryState
        query={index}
        loading={t("elements.reading")}
        error={
          index.isError
            ? t("elements.unread", { reason: repositoryRefusal(index.error) })
            : undefined
        }
      >
        {(data) => (
          <IndexBody
            project={project}
            branch={branch}
            index={data}
            readOnly={readOnly}
            onRetire={onRetire}
          />
        )}
      </QueryState>
    </section>
  );
}

/**
 * A problem as the panel says it: in parts (what happens, why, what to do, the detail and its
 * place) for those written so, else its sentence and its place.
 */
function Said({
  problem,
  project,
  children,
}: {
  problem: ElementIndex["problems"][number];
  project: Project;
  children: ReactNode;
}) {
  const parts = partsOf(problem);
  const risk = riskOf(problem);
  if (!parts) {
    return (
      <span>
        {saidText(problem)} {children}
      </span>
    );
  }
  return (
    <>
      <span className="font-medium">{parts.title}</span>
      <span>{parts.body}</span>
      {risk && (
        <RunsAtRisk projectId={project.id} environments={project.environments} risk={risk} />
      )}
      {parts.hint && <span className="text-xs text-muted-foreground">{parts.hint}</span>}
      <span className="text-xs text-muted-foreground">
        {parts.detail} {children}
      </span>
    </>
  );
}

/** The problem of a version broken without a new one, in the panel: its text, then what mends it. */
function Breaking({
  problem,
  project,
  branch,
  readOnly,
  workflow,
  link,
}: {
  problem: ElementIndex["problems"][number];
  project: Project;
  branch: string;
  readOnly: boolean;
  workflow: ElementIndex["elements"][number] | undefined;
  link: ReactNode;
}) {
  const breaking = useBreaking({
    projectId: project.id,
    branch,
    environments: project.environments,
    problem,
    workflow,
    readOnly,
  });
  return (
    <>
      <BreakingText breaking={breaking} />
      <BreakingActions breaking={breaking} link={link} />
    </>
  );
}

function IndexBody({
  project,
  branch,
  index,
  readOnly,
  onRetire,
}: {
  project: Project;
  branch: string;
  index: ElementIndex;
  readOnly: boolean;
  onRetire: ((path: string) => void) | undefined;
}) {
  const { t } = useTranslation(["editor", "common"]);
  // The kinds folded are the ones of the Elements panel of the editor: one choice for both.
  const folded = usePreference((preferences) => preferences.elementsFolded[project.id]) ?? [];
  const link = (path: string) => projectEditorLink(project.slug, { branch, path });
  const retiring = useRetiring(project, index).filter(
    (entry) => entry.retiring.kind === "retirable" || entry.retiring.kind === "waiting",
  );
  // Only the kinds listed below are shown: a branch with nothing else (one of an extension, which
  // has nodes) says there is no element, rather than showing an empty panel.
  const shown = index.elements.filter((element) =>
    ORDER.some((kind) => kind === listedAs(element)),
  );
  if (shown.length === 0 && index.problems.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("elements.none")}</p>;
  }
  const count = index.problems.length + retiring.length;
  return (
    <>
      {count > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t("elements.problems", { count })}
          </h3>
          <ul className="flex flex-col gap-1 text-sm">
            {index.problems.map((problem) => (
              <li
                key={`${problem.path}:${problem.code}:${problem.at?.from ?? 0}`}
                className="flex gap-2"
              >
                {problem.severity === "error" ? (
                  <CircleX
                    aria-label={t("common:words.error")}
                    className="mt-0.5 size-4 shrink-0 text-destructive"
                  />
                ) : (
                  <TriangleAlert
                    aria-label={t("common:words.warning")}
                    className="mt-0.5 size-4 shrink-0 text-status-waiting"
                  />
                )}
                <span className="flex flex-col items-start gap-1">
                  {problem.code === "breaking-without-version" ? (
                    <Breaking
                      problem={problem}
                      project={project}
                      branch={branch}
                      readOnly={readOnly}
                      workflow={index.elements.find(
                        (element) => element.kind === "workflow" && element.path === problem.path,
                      )}
                      link={
                        <Link {...link(problem.path)} className={cn("font-mono text-xs", textLink)}>
                          {fileOf(problem.path)}
                          {problem.at ? `:${problem.at.line}` : ""}
                        </Link>
                      }
                    />
                  ) : (
                    <Said problem={problem} project={project}>
                      <Link {...link(problem.path)} className={cn("font-mono text-xs", textLink)}>
                        {fileOf(problem.path)}
                        {problem.at ? `:${problem.at.line}` : ""}
                      </Link>
                    </Said>
                  )}
                </span>
              </li>
            ))}
            {retiring.map(({ path, retiring: state }) => (
              <li key={`retire:${path}`} className="flex gap-2">
                {state.kind === "retirable" ? (
                  <Archive
                    aria-label={t("elements.toRetire")}
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                ) : (
                  <Hourglass
                    aria-label={t("elements.waiting")}
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                )}
                <span className="flex flex-col items-start gap-1">
                  <span>
                    <Link {...link(path)} className={cn("font-mono text-xs", textLink)}>
                      {fileOf(path)}
                    </Link>{" "}
                    {state.kind === "retirable"
                      ? t("elements.retirable")
                      : t("elements.maybeRetirable", {
                          reasons:
                            state.kind === "waiting"
                              ? state.environments
                                  .map((environment) => `${environment.name} ${environment.why}`)
                                  .join(", ")
                              : "",
                        })}
                  </span>
                  {state.kind === "retirable" && !readOnly && onRetire && (
                    <Button size="sm" variant="outline" onClick={() => onRetire(path)}>
                      {t("elements.retire")}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ORDER.map((kind) => {
        const elements = index.elements
          .filter((element) => listedAs(element) === kind)
          .toSorted((a, b) => (identityOf(a) ?? a.path).localeCompare(identityOf(b) ?? b.path));
        if (elements.length === 0) return null;
        return (
          <div key={kind} className="flex flex-col gap-1">
            <h3 className="text-xs font-medium text-muted-foreground">
              <button
                type="button"
                aria-expanded={!folded.includes(kind)}
                onClick={() =>
                  setElementsFolded(
                    project.id,
                    folded.includes(kind)
                      ? folded.filter((other) => other !== kind)
                      : [...folded, kind],
                  )
                }
                className="flex w-full items-center gap-1.5 rounded text-left outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {PLURALS[kind]} · {elements.length}
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "ml-auto size-3.5 shrink-0 transition-transform duration-fast",
                    folded.includes(kind) && "-rotate-90",
                  )}
                />
              </button>
            </h3>
            <ul hidden={folded.includes(kind)} className="flex flex-col gap-1 text-sm">
              {elements.map((element) => (
                <li
                  key={`${element.path}:${element.at.from}`}
                  className="flex min-w-0 items-center gap-2"
                >
                  <Link
                    {...link(element.path)}
                    className={cn("truncate font-mono", textLink)}
                    title={`${KIND_WORDS[element.kind]} · ${element.path}`}
                  >
                    {identityOf(element) ?? fileOf(element.path)}
                  </Link>
                  {element.kind === "workflow" && severalVersions(element, elements) && (
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      v{element.version}
                    </span>
                  )}
                  {labelOf(element) !== undefined && (
                    <span className="truncate text-xs text-muted-foreground">
                      {labelOf(element)}
                    </span>
                  )}
                  <TriggerChip element={element} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {index.truncated && (
        <p className="text-xs text-muted-foreground">
          {t("elements.truncated", { count: index.elements.length })}
        </p>
      )}
    </>
  );
}

/**
 * The versions kept beside their workflow, `<slug>.v<N>.workflow.ts`, and whether each can be
 * retired (ADR 0022): every environment of the project read for its unfinished runs on it. Nothing
 * is read while the branch keeps none.
 */
function useRetiring(project: Project, index: ElementIndex) {
  const kept = index.elements.flatMap((element) =>
    element.kind === "workflow" && element.slug !== undefined && KEPT_VERSION.test(element.path)
      ? [{ path: element.path, slug: element.slug, version: element.version }]
      : [],
  );
  const readings = useEnvironmentReadings(project.id, project.environments, kept.length > 0);
  return kept.map((version): { path: string; retiring: Retiring } => ({
    path: version.path,
    retiring: retiringOf(version.slug, version.version, readings),
  }));
}

/**
 * Whether the version of a workflow says something: past the first, or beside another kept with
 * the same name, where « v2 » alone left the first without its number (test of 2026-12-15).
 */
function severalVersions(element: Element, among: readonly Element[]) {
  if (element.kind !== "workflow") return false;
  return (
    element.version > 1 ||
    among.some((other) => other !== element && identityOf(other) === identityOf(element))
  );
}
