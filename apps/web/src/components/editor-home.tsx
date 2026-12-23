import { kindOfPath } from "@repo/element-index";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  GitBranch,
  GitBranchPlus,
  GitCommitHorizontal,
  SquareFunction,
  Table,
  Workflow,
  Zap,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation, Trans } from "react-i18next";

import {
  createRepositoryBranch,
  getGetRepositoryQueryKey,
  getReadRepositoryTreeQueryOptions,
  useListJobs,
  useReadDev,
  useReadRepositoryFiles,
} from "#src/api/generated/api";
import type { DraftsDraftsItem, Job, Project } from "#src/api/generated/api.schemas";
import { BranchMenu } from "#src/components/branch-menu";
import { running, STEP_NAMES } from "#src/components/checks-status";
import { Consequence } from "#src/components/confirmation";
import { docPagesOf, filesWithDrafts } from "#src/components/documentation/pages";
import { KIND_WORDS } from "#src/components/element-heading";
import { ElementIndexPanel } from "#src/components/element-index";
import { fileIconOf } from "#src/components/file-explorer";
import { GoneBranchDrafts } from "#src/components/gone-branch-drafts";
import { Loading } from "#src/components/load-state";
import { NewApplicationDialog } from "#src/components/new-application-dialog";
import { PageHeading } from "#src/components/page-heading";
import { useWriteProject } from "#src/components/project-writes";
import { repositoryRefusal } from "#src/components/repository-settings";
import { JobStatusIcon } from "#src/components/status";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { Kbd } from "#src/components/ui/kbd";
import { textLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { i18n } from "#src/i18n/i18n";
import { fileName, folderOf } from "#src/lib/editor/files";
import { listOf } from "#src/lib/format";
import { overviewLink, projectEditorLink } from "#src/lib/links";
import { usePreference } from "#src/lib/preferences";
import { useCanWrite } from "#src/lib/rights";
import { keyLabel, KEYMAP, type Shortcut } from "#src/lib/ui/keymap";
import { cn } from "#src/lib/utils";

// The home of the editor, when no file is open (mockup V3-accueil, P18 of the big test): the
// branch, what waits to be committed, the files opened last, what one can create, the keys to
// know; then the elements of the branch and what is wrong with them.

const CARD = "flex flex-col gap-3 rounded-xl border bg-card p-4";

const NO_FILES: readonly string[] = [];

/**
 * The files opened last that the branch still has, or that a draft of it writes: one deleted since
 * (by a commit, on another branch, outside the tool) led to « Ce fichier n'existe pas ». Each is
 * looked for in its folder, read as the explorer reads it, which shares the answer; a file whose
 * folder is not read yet, or could not be, stays.
 */
function useStillThere(
  projectId: string,
  branch: string,
  files: readonly string[],
  drafts: readonly DraftsDraftsItem[] | undefined,
) {
  const folders = [...new Set(files.map(folderOf))];
  const queries = useQueries({
    queries: folders.map((path) =>
      getReadRepositoryTreeQueryOptions(
        projectId,
        { branch, path },
        { query: { staleTime: 30_000 } },
      ),
    ),
  });
  const byFolder = new Map(folders.map((path, index) => [path, queries[index]!]));
  const drafted = new Set(drafts?.map((draft) => draft.path));
  return files.filter((file) => {
    if (drafted.has(file)) return true;
    const folder = byFolder.get(folderOf(file))!;
    if (folder.data) return folder.data.entries.some((entry) => entry.path === file);
    return (folder.error as { status?: number } | null)?.status !== 404;
  });
}
const ROW_LINK = "flex rounded-md px-2 py-1.5 transition-colors hover:bg-muted";

const LETTERS = { added: "A", modified: "M", deleted: "D" } as const;
const LETTER_COLORS = {
  added: "text-status-completed",
  modified: "text-status-waiting",
  deleted: "text-destructive",
} as const;

/** The keys the home recalls, each said in a few words; the others are under « ? ». */
const KEYS = [
  { shortcut: KEYMAP.palette, name: "palette" },
  { shortcut: KEYMAP.searchFiles, name: "search" },
  { shortcut: KEYMAP.explorer, name: "explorer" },
  { shortcut: KEYMAP.save, name: "save" },
  { shortcut: KEYMAP.shortcuts, name: "all" },
] as const satisfies { shortcut: Shortcut; name: string }[];

/** The icon of a file, as the explorer draws it. */
function iconOf(path: string) {
  const Icon = fileIconOf(fileName(path));
  return <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;
}

/** Its folder, as the lists of files say it under its name. */
function placeOf(path: string) {
  return folderOf(path) || i18n.t("editor:files.root");
}

function Card({
  title,
  className,
  children,
}: {
  title: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(CARD, className)}>
      <h2 id={id} className="text-sm font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The pages of the project's documentation (#566): the README, then `docs/`, as the branch and its
 * drafts have them, each a link to its file; and the button of a new one.
 */
function DocPages({
  project,
  branch,
  drafts,
  creationRefused,
  onNewPage,
}: {
  project: Project;
  branch: string;
  drafts: readonly DraftsDraftsItem[] | undefined;
  creationRefused: boolean;
  onNewPage: () => void;
}) {
  const { t } = useTranslation("editor");
  const files = useReadRepositoryFiles(project.id, { branch }, { query: { staleTime: 30_000 } });
  const pages = files.data ? docPagesOf([...filesWithDrafts(files.data.paths, drafts)]) : undefined;
  return (
    <>
      {pages === undefined ? (
        files.isError ? (
          <p className="text-sm text-muted-foreground">{t("home.docs.unread")}</p>
        ) : (
          <Loading>{t("home.docs.loading")}</Loading>
        )
      ) : pages.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("home.docs.none")}</p>
      ) : (
        <ul aria-label={t("home.docs.pages")} className="-mx-2 flex flex-col gap-0.5">
          {pages.map((page) => (
            <li key={page}>
              <Link
                {...projectEditorLink(project.slug, { branch, path: page })}
                title={page}
                className={cn(ROW_LINK, "items-center gap-2")}
              >
                {iconOf(page)}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-mono text-sm">{fileName(page)}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {placeOf(page)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <WritersOnly>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={creationRefused}
          onClick={onNewPage}
        >
          <BookOpen aria-hidden /> {t("home.docs.new")}
        </Button>
      </WritersOnly>
    </>
  );
}

/** The step a job is at, or stopped at, as it reads in a sentence. */
function stepOf(job: Job, status: "running" | "failed") {
  const step = job.steps.find((candidate) => candidate.status === status);
  return step ? STEP_NAMES[step.name].toLowerCase() : undefined;
}

/** Where a job stands: under way and at which step, passed and when, or failed, where and when. */
function JobLine({
  job,
  words,
}: {
  job: Job;
  words: { running: string; passed: string; failed: string };
}) {
  const { t } = useTranslation("editor");
  if (running(job)) {
    return (
      <p className="flex items-start gap-1.5">
        <JobStatusIcon state="running" className="mt-0.5" />
        <span role="status">
          {t("home.job.atStep", {
            state: words.running,
            step: stepOf(job, "running") ?? STEP_NAMES.checkout.toLowerCase(),
          })}
        </span>
      </p>
    );
  }
  if (job.status === "passed") {
    return (
      <p className="flex items-start gap-1.5">
        <JobStatusIcon state="passed" className="mt-0.5" />
        <span>
          {words.passed} <Time value={job.endedAt} />
        </span>
      </p>
    );
  }
  if (job.held !== undefined) {
    return (
      <p className="flex items-start gap-1.5">
        <JobStatusIcon state="held" className="mt-0.5" />
        <span>
          <Trans
            t={t}
            i18nKey="home.job.held"
            components={{ when: <Time value={job.endedAt} /> }}
          />
        </span>
      </p>
    );
  }
  const step = stepOf(job, "failed");
  return (
    <p className="flex items-start gap-1.5">
      <JobStatusIcon state="failed" className="mt-0.5" />
      <span>
        {step ? t("home.job.atStep", { state: words.failed, step }) : words.failed},{" "}
        <Time value={job.endedAt} />
      </span>
    </p>
  );
}

/** Nothing to say yet, muted. */
function Quiet({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-muted-foreground">
      <JobStatusIcon state="none" className="mt-0.5 text-muted-foreground" />
      <span>{children}</span>
    </p>
  );
}

/**
 * The last deployment of Dev (ADR 0020), whatever branch it runs: under way, passed or failed,
 * and when; the code it runs. Read again as its page reads it: every 2 s while a deploy runs.
 */
function DevState({
  project,
  environment,
}: {
  project: Project;
  environment: Project["environments"][number];
}) {
  const { t } = useTranslation("editor");
  const dev = useReadDev(project.id, environment.id, {
    query: {
      refetchInterval: (query) => (running(query.state.data?.job) ? 2000 : 15_000),
    },
  });
  const state = dev.data;
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-medium text-muted-foreground">{environment.name}</dt>
      <dd className="flex flex-col gap-1">
        {/* The data first: a read again that fails keeps what Dev ran. */}
        {state === undefined ? (
          dev.isError ? (
            <p className="text-destructive">
              {t("home.dev.unread", {
                environment: environment.name,
                reason: repositoryRefusal(dev.error),
              })}
            </p>
          ) : (
            <p className="text-muted-foreground">{t("home.reading")}</p>
          )
        ) : (
          <>
            {state.job === null ? (
              state.commit === null ? (
                <Quiet>
                  {state.head === null
                    ? t("home.dev.noBranch", { branch: state.branch })
                    : t("home.dev.never")}
                </Quiet>
              ) : (
                <p className="flex items-start gap-1.5">
                  <JobStatusIcon state="passed" className="mt-0.5" />
                  <span>
                    <Trans
                      t={t}
                      i18nKey="home.dev.deployed"
                      components={{ when: <Time value={state.deployedAt} /> }}
                    />
                  </span>
                </p>
              )
            ) : (
              <JobLine
                job={state.job}
                words={{
                  running: t("home.dev.running"),
                  passed: t("home.dev.passed"),
                  failed: t("home.dev.failed"),
                }}
              />
            )}
            <p className="text-xs text-muted-foreground">
              <Trans
                t={t}
                i18nKey={state.commit === null ? "home.dev.runs" : "home.dev.runsAt"}
                values={{ branch: state.branch, commit: state.commit?.slice(0, 7) }}
                components={{ code: <code className="font-mono" /> }}
              />{" "}
              {/* Its sentence already ends with the dot that separates it from the link. */}
              <Link
                {...overviewLink({ project: project.slug, environment: environment.slug })}
                className={textLink}
              >
                {t("home.dev.open", { environment: environment.name })}
              </Link>
            </p>
          </>
        )}
      </dd>
    </div>
  );
}

/**
 * The latest checks of the branch, the CI of the tool (ADR 0019), said in a line: the explorer
 * has their detail and runs them, and reads them again while they run.
 */
function ChecksState({ projectId, branch }: { projectId: string; branch: string }) {
  const { t } = useTranslation("editor");
  const canWrite = useCanWrite();
  const jobs = useListJobs(projectId, { branch });
  const latest = jobs.data?.jobs[0];
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-medium text-muted-foreground">
        <Trans
          t={t}
          i18nKey="home.checks.title"
          values={{ branch }}
          components={{ code: <code className="font-mono" /> }}
        />
      </dt>
      <dd>
        {/* Not read is not none. */}
        {jobs.data === undefined ? (
          jobs.isError ? (
            <p className="text-destructive">
              {t("home.checks.unread", { reason: repositoryRefusal(jobs.error) })}
            </p>
          ) : (
            <p className="text-muted-foreground">{t("home.reading")}</p>
          )
        ) : latest === undefined ? (
          <Quiet>{t(canWrite ? "home.checks.none" : "home.checks.noneRead")}</Quiet>
        ) : (
          <JobLine
            job={latest}
            words={{
              running: t("home.checks.running"),
              passed: t("home.checks.passed"),
              failed: t("home.checks.failed"),
            }}
          />
        )}
      </dd>
    </div>
  );
}

/**
 * The branch Dev follows is not in the repository: said where the work is created, with the way
 * out, the branch made from the default one and gone to. The tool makes it with a new project.
 */
function MakeDevBranch({
  projectId,
  branch,
  dev,
  from,
  onMade,
}: {
  projectId: string;
  branch: string;
  dev: string;
  from: string;
  onMade: (branch: string) => void;
}) {
  const { t } = useTranslation("editor");
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  return (
    <div className="flex flex-col gap-2">
      <Consequence tone="warning" title={t("home.create.protected", { branch })}>
        {t("home.create.devMissing", { dev })}
      </Consequence>
      <Button
        size="sm"
        className="self-start"
        disabled={sending}
        onClick={async () => {
          setFailure(undefined);
          setSending(true);
          try {
            await createRepositoryBranch(projectId, { name: dev, from });
            await queryClient.invalidateQueries({ queryKey: getGetRepositoryQueryKey(projectId) });
            onMade(dev);
          } catch (error) {
            setFailure(repositoryRefusal(error));
          } finally {
            setSending(false);
          }
        }}
      >
        <GitBranchPlus aria-hidden /> {t("home.create.makeDev", { dev })}
      </Button>
      {failure !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
    </div>
  );
}

export function EditorHome({
  project,
  workspace,
  branch,
  drafts,
  draftsFailed,
  protectedBy,
  creationRefused,
  onBranch,
  onChanges,
  onNewWorkflow,
  onNewFunction,
  onNewEvent,
  onNewTable,
  onNewPage,
  onRetire,
}: {
  project: Project;
  workspace: { defaultBranch: string; branches: { name: string }[] };
  branch: string;
  /** The drafts of the branch; undefined until they are read. */
  drafts: readonly DraftsDraftsItem[] | undefined;
  /** Why the drafts could not be read. */
  draftsFailed: string | undefined;
  /** The protected environment whose branch this is: read only. */
  protectedBy: string | undefined;
  creationRefused: boolean;
  onBranch: (branch: string) => void;
  onChanges: () => void;
  onNewWorkflow: () => void;
  onNewFunction: () => void;
  onNewEvent: () => void;
  onNewTable: () => void;
  /** « Nouvelle page » of the documentation (#566). */
  onNewPage: () => void;
  /** « Retirer » a version kept beside its workflow: its deletion asked, then a draft. */
  onRetire?: (path: string) => void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const canWrite = useCanWrite();
  const writeProject = useWriteProject();
  const [creatingApplication, setCreatingApplication] = useState(false);
  const opened = usePreference((preferences) => preferences.recentFiles[project.id]) ?? NO_FILES;
  const recent = useStillThere(project.id, branch, opened, drafts);
  const following = project.environments
    .filter((environment) => environment.branch === branch)
    .map((environment) => environment.name);
  const notes = [
    branch === workspace.defaultBranch ? t("branch.repositoryDefault") : undefined,
    following.length > 0 ? t("branch.followed", { environments: listOf(following) }) : undefined,
    protectedBy && canWrite ? t("branch.locked") : undefined,
  ].filter((note) => note !== undefined);
  const note = notes.join(" · ");
  const branchId = useId();
  // The environment the tool deploys itself (ADR 0020), whatever branch it runs.
  const dev = project.environments.find((environment) => environment.deployedByTool);
  // The branch Dev follows, when the repository has none of that name (an imported one).
  const missingDevBranch =
    dev?.branch != null && !workspace.branches.some((known) => known.name === dev.branch)
      ? dev.branch
      : undefined;

  return (
    // A page to read, in a column in the middle of the pane, in two columns when it is wide.
    <div className="@container/home">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
        <div className="flex flex-col gap-1">
          <PageHeading>{t("common:nav.editor")}</PageHeading>
          <p className="text-sm text-muted-foreground">{t("home.hint")}</p>
        </div>

        {project.applications.length === 0 && canWrite && (
          <Card title={t("home.noApplication.title")}>
            <p className="text-sm text-muted-foreground">{t("home.noApplication.body")}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => setCreatingApplication(true)}
            >
              {t("home.noApplication.action")}
            </Button>
            <NewApplicationDialog
              project={project}
              open={creatingApplication}
              onOpenChange={setCreatingApplication}
              write={writeProject}
            />
          </Card>
        )}

        {/* The branch, across the columns: its button goes under what it says in a narrow pane. */}
        <section
          aria-labelledby={branchId}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card p-4"
        >
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted text-muted-foreground"
          >
            <GitBranch className="size-4" />
          </span>
          <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
            <h2 id={branchId} className="text-sm font-semibold">
              <Trans
                t={t}
                i18nKey="branch.titled"
                values={{ branch }}
                components={{ code: <span className="font-mono font-medium break-all" /> }}
              />
            </h2>
            <p className="text-sm text-muted-foreground">
              {note ? note.charAt(0).toUpperCase() + note.slice(1) : t("branch.unfollowed")}
            </p>
          </div>
          <BranchMenu
            change
            project={project}
            workspace={workspace}
            branch={branch}
            onBranch={onBranch}
          />
        </section>

        <WritersOnly>
          <GoneBranchDrafts
            project={project}
            branches={workspace.branches.map((known) => known.name)}
            onBranch={onBranch}
          />
        </WritersOnly>

        {/* Cards side by side share a height: the two columns stay level. */}
        <div className="grid gap-4 @2xl/home:grid-cols-2">
          {(canWrite || drafts === undefined || drafts.length > 0) && (
            <Card
              title={
                drafts === undefined
                  ? t("home.changes.title")
                  : t("home.changes.counted", { count: drafts.length })
              }
            >
              {drafts === undefined ? (
                // Not read is not none.
                draftsFailed ? (
                  <p className="text-sm text-destructive">{draftsFailed}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("drafts.reading")}</p>
                )
              ) : drafts.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("home.changes.none")}</p>
              ) : (
                <>
                  <ul className="-mx-2 flex flex-col gap-0.5">
                    {drafts.map((draft) => (
                      <li key={draft.path}>
                        <Link
                          {...projectEditorLink(project.slug, { branch, path: draft.path })}
                          title={draft.path}
                          className={cn(ROW_LINK, "flex-col gap-0.5")}
                        >
                          <span className="flex min-w-0 items-center gap-2 text-sm">
                            <span
                              aria-hidden
                              className={cn(
                                "w-3 shrink-0 font-mono text-xs font-semibold",
                                LETTER_COLORS[draft.kind],
                              )}
                            >
                              {LETTERS[draft.kind]}
                            </span>
                            <span className="sr-only">
                              {t("common:labelled", {
                                label: t(`drafts.kinds.${draft.kind}`),
                                text: "",
                              })}
                            </span>
                            {iconOf(draft.path)}
                            <span className="min-w-0 truncate font-mono">
                              {fileName(draft.path)}
                            </span>
                            {(draft.stale || draft.conflicted) && (
                              <span className="ml-auto shrink-0 text-xs text-destructive">
                                {draft.stale ? t("drafts.stale") : t("drafts.conflicted")}
                              </span>
                            )}
                          </span>
                          <span className="truncate pl-[2.625rem] font-mono text-xs text-muted-foreground">
                            {placeOf(draft.path)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <WritersOnly>
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      disabled={protectedBy !== undefined}
                      onClick={onChanges}
                    >
                      <GitCommitHorizontal aria-hidden /> {t("home.changes.open")}
                    </Button>
                  </WritersOnly>
                </>
              )}
            </Card>
          )}

          <Card title={t("common:fields.state")}>
            <dl className="flex flex-col gap-3 text-sm">
              {dev && <DevState project={project} environment={dev} />}
              <ChecksState projectId={project.id} branch={branch} />
            </dl>
          </Card>

          <Card title={t("home.recent.title")}>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("home.recent.none")}</p>
            ) : (
              <ul className="-mx-2 flex flex-col gap-0.5">
                {recent.map((file) => {
                  const kind = kindOfPath(file);
                  return (
                    <li key={file}>
                      <Link
                        {...projectEditorLink(project.slug, { branch, path: file })}
                        title={file}
                        className={cn(ROW_LINK, "items-center gap-2")}
                      >
                        {iconOf(file)}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-mono text-sm">{fileName(file)}</span>
                          <span className="truncate font-mono text-xs text-muted-foreground">
                            {placeOf(file)}
                          </span>
                        </span>
                        {kind !== undefined && kind !== "module" && (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {KIND_WORDS[kind]}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title={t("home.docs.title")}>
            <DocPages
              project={project}
              branch={branch}
              drafts={drafts}
              creationRefused={creationRefused}
              onNewPage={onNewPage}
            />
          </Card>

          <WritersOnly>
            <Card title={t("home.create.title")}>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={creationRefused}
                  onClick={onNewWorkflow}
                >
                  <Workflow aria-hidden /> {t("create.workflow")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={creationRefused}
                  onClick={onNewFunction}
                >
                  <SquareFunction aria-hidden /> {t("create.function")}
                </Button>
                <Button variant="outline" size="sm" disabled={creationRefused} onClick={onNewEvent}>
                  <Zap aria-hidden /> {t("create.event")}
                </Button>
                <Button variant="outline" size="sm" disabled={creationRefused} onClick={onNewTable}>
                  <Table aria-hidden /> {t("create.table")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("home.create.hint")}</p>
              {missingDevBranch !== undefined && protectedBy !== undefined && (
                <MakeDevBranch
                  projectId={project.id}
                  branch={branch}
                  dev={missingDevBranch}
                  from={workspace.defaultBranch}
                  onMade={onBranch}
                />
              )}
            </Card>
          </WritersOnly>

          {/* A touch screen has no keyboard to learn. */}
          <Card title={t("home.shortcuts")} className="pointer-coarse:hidden">
            <dl className="flex flex-col gap-2 text-sm">
              {KEYS.filter(({ name }) => canWrite || name !== "save").map(({ shortcut, name }) => (
                <div
                  key={shortcut.keys}
                  className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3"
                >
                  <dt>
                    <Kbd>{keyLabel(shortcut.keys)}</Kbd>
                  </dt>
                  <dd>{t(`home.keys.${name}`)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>

        <ElementIndexPanel
          project={project}
          branch={branch}
          readOnly={protectedBy !== undefined || !canWrite}
          onRetire={onRetire}
        />
      </div>
    </div>
  );
}
