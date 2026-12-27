import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FileWarning, GitMerge, TriangleAlert } from "lucide-react";
import { type RefObject, useId, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getGetRepositoryQueryKey,
  getListJobsQueryKey,
  mergeBranches,
  useCheckBranchExtensions,
  useCheckBranchMigrations,
  useCompareBranches,
  useListJobs,
  useTryMigrations,
} from "#src/api/generated/api";
import type { BranchComparison, Project } from "#src/api/generated/api.schemas";
import { ResolveBranchConflicts } from "#src/components/branch-conflicts";
import { BranchSelect } from "#src/components/branch-select";
import { ConfirmHeading } from "#src/components/confirmation";
import { useMergeFixes } from "#src/components/extensions/merge-fixes";
import { useServerMessages } from "#src/components/extensions/server-messages";
import { type FoldItem, FoldList } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { failedStepOf } from "#src/components/job-words";
import { LoadError } from "#src/components/load-state";
import { refusedBy } from "#src/components/migration-fix/trial-summary";
import { losesRows, MigrationWarnings } from "#src/components/migration-warnings";
import { readDevAgain } from "#src/components/plan-follows-dev";
import { repositoryRefusal } from "#src/components/repository-settings";
import { TypeAllHint } from "#src/components/type-all-hint";
import { Button, buttonVariants } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { answeredProblem, answeredSaid } from "#src/lib/api-error";
import { readApplicationsAgain } from "#src/lib/applications-read";
import { fixMigrationLink, projectEditorLink } from "#src/lib/links";
import { hideToast, showToast } from "#src/lib/toasts";

/** What merging does, by the state of the two branches (the words of the requests of ADR 0029). */
const EFFECT = wordsOf<BranchComparison["state"]>(
  ["fast_forward", "merge", "absent", "conflicts", "up_to_date", "unrelated"],
  (state) => i18n.t(`requests:effect.${state}`),
);

const MERGEABLE = new Set<BranchComparison["state"]>(["fast_forward", "merge", "absent"]);

/** The action of a line of what is left to settle: a plain word at its right. */
const LINE_ACTION =
  "shrink-0 rounded-sm px-2 text-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** The protected environment whose branch is merged into, if it is one's. */
const protectedTarget = (project: Project, target: string) =>
  project.environments.find((candidate) => candidate.protected && candidate.branch === target);

/** Why a merge was refused, in the words of the page. */
function refusal(error: unknown) {
  switch (answeredProblem(error)) {
    case "branch_moved":
      return i18n.t("requests:refused.branchMoved");
    case "remote_moved":
      return i18n.t("requests:refused.remoteMoved");
    case "remote_refused": {
      const said = answeredSaid(error);
      return said
        ? i18n.t("requests:refused.remoteRefusedSaying", { said })
        : i18n.t("requests:refused.remoteRefused");
    }
    case "merge_conflict":
      return i18n.t("requests:refused.conflict");
    default:
      return repositoryRefusal(error);
  }
}

/**
 * The branch proposed to merge into: that of Dev, where work goes back to; from Dev, that of
 * Staging; else the default one. The first of the list was another work branch, merged into
 * without being seen (tried on test-nocode).
 */
function proposedTarget(project: Project, defaultBranch: string, targets: string[]) {
  const of = (slug: string) =>
    project.environments.find((environment) => environment.slug === slug)?.branch;
  return (
    [of("dev"), of("staging"), defaultBranch].find(
      (name) => name != null && targets.includes(name),
    ) ?? targets[0]
  );
}

function typeHint(name: string) {
  const capitals = name.match(/\p{Lu}/gu)?.length ?? 0;
  return capitals === 0
    ? i18n.t("requests:merge.type", { name })
    : i18n.t("requests:merge.typeCapitals", { name, count: capitals });
}

/**
 * « Merge into… » (ADR 0048): the branch worked on, merged into another through git, with or
 * without a remote. The target is chosen among the branches; what the merge does is said, on the
 * heads the page read; the name of the environment is typed when the target is the branch of a
 * protected one. Files in conflict are listed: they are settled on the source first.
 */
export function BranchMergeDialog({
  project,
  source,
  branches,
  defaultBranch,
  open,
  onOpenChange,
  finalFocus,
}: {
  project: Project;
  source: string;
  /** The branches of the repository. */
  branches: string[];
  defaultBranch: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation(["requests", "editor", "common", "fixMigration"]);
  const id = useId();
  const queryClient = useQueryClient();
  const field = useRef<HTMLInputElement>(null);
  const settledFocus = useRef<HTMLButtonElement>(null);
  const targets = branches.filter((name) => name !== source);
  const [chosen, setChosen] = useState<string>();
  const target = chosen ?? proposedTarget(project, defaultBranch, targets);
  const [typed, setTyped] = useState("");
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const comparison = useCompareBranches(
    project.id,
    { source, target: target ?? "" },
    { query: { enabled: open && target !== undefined } },
  );
  const compared = comparison.data;
  const environment = target === undefined ? undefined : protectedTarget(project, target);
  const exact = environment === undefined || typed === environment.name;
  const mergeable = compared !== undefined && MERGEABLE.has(compared.state);
  const waits = compared?.unwritten === "writing";
  // Conflict marks left in the files the source changed (an update of an extension that met a
  // change of the person): refused, as they would break the code of the target (#1462).
  const marked = compared?.marked ?? [];
  const able = mergeable && !waits && marked.length === 0 && target !== undefined;
  // What the merge brings that is known not to work: warned, never refused (the checks and the
  // migrations are the owner's to weigh; test of 2026-12-23, H9).
  const checks = useListJobs(
    project.id,
    { branch: source, kind: "checks" },
    { query: { enabled: open } },
  );
  const latestChecks = checks.data?.jobs[0];
  const checksFailed = latestChecks?.status === "failed";
  const migrations = useCheckBranchMigrations(
    project.id,
    { source, target: target ?? "" },
    { query: { enabled: open && mergeable && target !== undefined } },
  );
  const migrationState = migrations.data?.state;
  // Extensions that need what the other branch removed or updated (ADR 0091): warned too.
  const extensions = useCheckBranchExtensions(
    project.id,
    { source, target: target ?? "" },
    { query: { enabled: open && mergeable && target !== undefined } },
  );
  const { say } = useServerMessages();
  // Said in the language of the console, from the codes the API gives; one without a code as written.
  const extensionFixes = extensions.data?.fixes ?? [];
  // A requirement that no extension gives has a line of its own, with its fixes: not said twice.
  const fixed = (problem: string) =>
    extensionFixes.length > 0 &&
    (extensions.data?.said ?? []).some(
      (said) => said.text === problem && said.message?.code === "noGiver",
    );
  const extensionProblems = (extensions.data?.problems ?? [])
    .filter((problem) => !fixed(problem))
    .map((problem) => say(extensions.data?.said, problem));
  const extensionConflict = extensions.data?.conflict === true;
  const fixing = useMergeFixes({
    project,
    source,
    target: target ?? "",
    heads: { source: compared?.source.head ?? "", target: compared?.target.head ?? null },
    fixes: compared !== undefined && target !== undefined ? extensionFixes : [],
    focusAfter: settledFocus,
    onChanged: () => {
      void extensions.refetch();
      void comparison.refetch();
    },
  });
  // What Dev would refuse of the migrations the merge brings, tried on its rows: only when the
  // merge goes into the branch Dev deploys (H4).
  const dev = project.environments.find(({ slug }) => slug === "dev");
  const intoDev = dev !== undefined && target !== undefined && dev.branch === target;
  const trial = useTryMigrations(
    project.id,
    { branch: source },
    { query: { enabled: open && mergeable && intoDev, staleTime: 0, gcTime: 0, retry: false } },
  );
  const refused = intoDev ? refusedBy(trial.data) : undefined;
  // What the migrations the merge brings may do to the rows of the target, as the executor reads
  // it from their SQL: the same list the checks badge and `merge_branches` of the MCP give (H8).
  const rowWarnings = (compared?.migrations ?? []).flatMap(({ warnings }) => warnings);
  const losesData = losesRows(rowWarnings);
  // What is left to settle, one line each: the group of the dialog, in the order of the mockup.
  const issues: FoldItem[] = [
    ...(checksFailed
      ? [
          {
            key: "checks",
            name: t("warnings.checks"),
            note:
              latestChecks && failedStepOf(latestChecks)
                ? t("warnings.checksAt", { step: failedStepOf(latestChecks), target })
                : t("warnings.checksAlone", { target }),
          },
        ]
      : []),
    ...(refused !== undefined && dev !== undefined
      ? [
          {
            key: "refused",
            name: t("fixMigration:refused.title", { environment: dev.name, name: refused.name }),
            note: t(
              refused.count === 0
                ? "fixMigration:refused.statementBody"
                : "fixMigration:refused.body",
              {
                environment: dev.name,
                count: refused.count,
                tables: t("fixMigration:tablesCount", { count: refused.tables }),
              },
            ),
            end: () => (
              <Link
                {...fixMigrationLink({ project: project.slug, environment: dev.slug }, source)}
                aria-label={t("fixMigration:refused.fix")}
                className={LINE_ACTION}
                onClick={() => onOpenChange(false)}
              >
                {t("fixMigration:refused.fixShort")}
              </Link>
            ),
          },
        ]
      : []),
    ...(migrationState === "failed" && refused === undefined
      ? [
          {
            key: "migration",
            name: t("warnings.migration"),
            note: t("warnings.migrationLine", {
              path: migrations.data?.path ?? "",
              message: migrations.data?.message ?? "",
            }),
            end: () => (
              <Link
                {...projectEditorLink(project.slug, { branch: source, migration: true })}
                className={LINE_ACTION}
                onClick={() => onOpenChange(false)}
              >
                {t("warnings.see")}
              </Link>
            ),
          },
        ]
      : []),
    ...fixing.items,
    ...(extensionProblems.length > 0
      ? [
          {
            key: "extensions",
            name: extensionProblems.join(" "),
            note: t("warnings.extensionsWhy", { source, target }),
          },
        ]
      : []),
    ...(extensionConflict
      ? [
          {
            key: "extensionsConflict",
            name: t("warnings.extensionsConflict"),
            note: t("warnings.extensionsConflictLine", { target }),
          },
        ]
      : []),
    ...(migrationState === "unknown"
      ? [
          {
            key: "migrationUnknown",
            name: t("warnings.migrationUnknown"),
            note: t("warnings.migrationUnknownLine", { target }),
          },
        ]
      : []),
  ];

  const warned =
    checksFailed ||
    extensionProblems.length > 0 ||
    extensionConflict ||
    migrationState === "failed" ||
    migrationState === "unknown" ||
    !!refused ||
    rowWarnings.length > 0;

  const close = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setTyped("");
      setFailure(undefined);
      setChosen(undefined);
    }
    onOpenChange(next);
  };

  return (
    <DialogShell
      alert={environment !== undefined}
      open={open}
      onOpenChange={close}
      className="max-w-[30rem] p-5"
      initialFocus={environment !== undefined ? field : undefined}
      finalFocus={finalFocus}
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!exact || !able || busy || compared === undefined || target === undefined) return;
          setFailure(undefined);
          setBusy(true);
          try {
            await mergeBranches(
              project.id,
              {
                expected: { source: compared.source.head, target: compared.target.head },
              },
              { source, target },
            );
            // Its branches moved: the settings and the editor read them again.
            void queryClient.invalidateQueries({ queryKey: getGetRepositoryQueryKey(project.id) });
            void queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(project.id) });
            void readApplicationsAgain(queryClient, project.id);
            // A Dev of the target deploys: its badge shows now, not at its next read.
            readDevAgain(queryClient, project);
            showToast("branch-merge", {
              text: t("merge.done", { source, target }),
              closeLabel: t("common:actions.close"),
              onClose: () => hideToast("branch-merge"),
            });
            setTyped("");
            onOpenChange(false);
          } catch (error) {
            setFailure(refusal(error));
            void comparison.refetch();
          } finally {
            setBusy(false);
          }
        }}
      >
        <ConfirmHeading plain title={t("branchMerge.title", { source })} target={source} />
        <Field>
          <FieldLabel htmlFor={`${id}-target`}>{t("branchMerge.target")}</FieldLabel>
          <BranchSelect
            id={`${id}-target`}
            value={target ?? ""}
            names={targets}
            project={project}
            disabled={targets.length === 0 || busy}
            onValueChange={(next) => {
              setChosen(next);
              setTyped("");
              setFailure(undefined);
            }}
          />
        </Field>
        {targets.length === 0 && <FormError message={t("branchMerge.alone")} />}
        {target !== undefined && comparison.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("compare.loading")}
          </p>
        )}
        {target !== undefined && compared === undefined && comparison.isError && (
          <LoadError onRetry={() => comparison.refetch()}>{t("compare.failed")}</LoadError>
        )}
        {compared !== undefined && (
          <>
            <Dialog.Description className="text-sm">
              {EFFECT[compared.state]}{" "}
              {mergeable &&
                compared.commits.total > 0 &&
                t("merge.commits", { count: compared.commits.total, target })}{" "}
              {issues.length > 0 && t("merge.points", { count: issues.length })}
            </Dialog.Description>
            {compared.state === "conflicts" && target !== undefined && (
              <ResolveBranchConflicts
                project={project}
                source={source}
                target={target}
                focusAfter={settledFocus}
                onSettled={() => void comparison.refetch()}
              />
            )}
            {compared.conflicts.length > 0 && (
              <ul aria-label={t("compare.conflicts")} className="flex list-disc flex-col pl-5">
                {compared.conflicts.map((path) => (
                  <li key={path} className="font-mono text-sm break-all">
                    {path}
                  </li>
                ))}
              </ul>
            )}
            {marked.length > 0 && (
              <>
                <p className="text-sm text-muted-foreground">
                  {t("warnings.markedWhy", { target, source })}
                </p>
                <FoldList
                  groups={[
                    {
                      id: "marked",
                      label: t("warnings.marked", { branch: source, count: marked.length }),
                      icon: FileWarning,
                      color: "red",
                      items: marked.map((path) => ({
                        key: path,
                        name: path,
                        code: true,
                        alert: true,
                      })),
                    },
                  ]}
                />
                <Link
                  {...projectEditorLink(project.slug, {
                    branch: source,
                    path: marked[0] as string,
                  })}
                  className={buttonVariants()}
                  onClick={() => onOpenChange(false)}
                >
                  {t("merge.settle")}
                </Link>
              </>
            )}
            {rowWarnings.length > 0 && <MigrationWarnings warnings={rowWarnings} target={target} />}
            {issues.length > 0 && (
              <FoldList
                groups={[
                  {
                    id: "settle",
                    label: t("warnings.settle"),
                    icon: TriangleAlert,
                    color: "amber",
                    items: issues,
                  },
                ]}
              />
            )}
            {fixing.status}
            {waits && (
              <p role="status" className="text-sm text-muted-foreground">
                {t("compare.writing.migrations", { branch: source })}
              </p>
            )}
          </>
        )}
        {environment !== undefined && target !== undefined && (
          <Field>
            <FieldLabel htmlFor={`${id}-environment`}>
              <span>
                <Trans
                  t={t}
                  i18nKey="merge.confirm"
                  values={{ target, environment: environment.name }}
                  components={{ b: <strong className="font-semibold" /> }}
                />
              </span>
            </FieldLabel>
            <Input
              ref={field}
              id={`${id}-environment`}
              value={typed}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={`${id}-hint`}
              onChange={(event) => setTyped(event.target.value)}
            />
            <FieldDescription id={`${id}-hint`}>{typeHint(environment.name)}</FieldDescription>
          </Field>
        )}
        <FormError message={failure} />
        <DialogActions className="max-[30rem]:flex-col-reverse max-[30rem]:items-stretch">
          <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
            {t("back")}
          </Dialog.Close>
          <Button
            ref={settledFocus}
            type="submit"
            variant={losesData ? "destructive" : refused ? "outline" : "default"}
            disabled={!exact || !able || busy}
          >
            <GitMerge aria-hidden />{" "}
            {busy ? t("merge.merging") : warned ? t("merge.anyway") : t("merge.action")}
          </Button>
        </DialogActions>
        {environment !== undefined && <TypeAllHint done={exact}>{t("merge.typeAll")}</TypeAllHint>}
      </form>
    </DialogShell>
  );
}
