import { TOOL_SIDE } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, RefreshCw, X } from "lucide-react";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getGetRepositoryQueryKey,
  getReadToolCodeConflictQueryOptions,
  getReadToolCodeQueryKey,
  updateToolCode,
  useGetRepository,
  useReadToolCode,
} from "#src/api/generated/api";
import type {
  Project,
  Repository,
  ToolCode,
  UpdatedToolCode,
} from "#src/api/generated/api.schemas";
import { BranchSelect } from "#src/components/branch-select";
import { Consequence } from "#src/components/confirmation";
import {
  type Choices,
  chosenFiles,
  ConflictFiles,
  type ConflictSides,
  settledCount,
  withChoice,
} from "#src/components/conflict-files";
import { LoadError, QueryState } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { Summary } from "#src/components/ui/disclosure";
import { Field, FieldLabel } from "#src/components/ui/field";
import { textLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { impactsOf } from "#src/lib/data/tool-code-impact";
import { projectEditorLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

type Workspace = NonNullable<Repository["workspace"]>;

/**
 * The update of the code the tool wrote in the project (ADR 0030, K2), in a tab of its own of the
 * settings (feedback RG-4): what the tool wrote, when it last did, what an update changes and what
 * taking it or not means, then the branch that brings it, to review and merge in the editor.
 * Compared as the tab opens, on the branch Dev runs unless another is chosen: the engine is tried
 * there before it goes further.
 */
export function ToolCodeSection({ project }: { project: Project }) {
  const { t } = useTranslation(["repository", "common"]);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const query = useGetRepository(project.id);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <div className="flex flex-col gap-2">
        <h2 id={id} className="text-base font-semibold">
          {t("toolCode.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("toolCode.hint")}</p>
        <details className="group text-sm">
          <Summary className="w-fit rounded-sm py-1 font-medium pointer-coarse:min-h-11 pointer-coarse:items-center">
            {t("toolCode.howItWorks")}
          </Summary>
          <p className="mt-1 pl-6 text-muted-foreground">{t("toolCode.description")}</p>
        </details>
      </div>
      <QueryState query={query} loading={t("loading")} error={t("failed")}>
        {(repository) =>
          repository.createdAt === null ? (
            <p className="text-sm">{t("toolCode.noRepository")}</p>
          ) : repository.workspace === null ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
              <p className="text-sm">{t("branches.unreadable")}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                <RefreshCw aria-hidden /> {t("common:actions.retry")}
              </Button>
            </div>
          ) : repository.workspace.branches.length === 0 ? (
            <p className="text-sm">{t("toolCode.noBranch")}</p>
          ) : (
            <Update
              project={project}
              workspace={repository.workspace}
              busy={busy}
              onBusy={setBusy}
            />
          )
        }
      </QueryState>
    </section>
  );
}

function Update({
  project,
  workspace,
  busy,
  onBusy,
}: {
  project: Project;
  workspace: Workspace;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const id = useId();
  const names = workspace.branches.map((branch) => branch.name);
  const ofDev = project.environments.find((environment) => environment.deployedByTool)?.branch;
  const [chosen, setChosen] = useState(
    ofDev != null && names.includes(ofDev) ? ofDev : workspace.defaultBranch,
  );
  const branch = names.includes(chosen) ? chosen : names[0]!;
  const [made, setMade] = useState<UpdatedToolCode>();
  // Read once as it opens, the whole project written again for it: not at each return to the tab.
  const read = useReadToolCode(
    project.id,
    { branch },
    { query: { gcTime: 0, staleTime: Infinity, enabled: made === undefined } },
  );

  if (made) {
    return (
      <>
        <p role="alert" className="text-sm">
          {t("toolCode.made", { branch: made.branch })}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setMade(undefined)}>
            {t("toolCode.again")}
          </Button>
          <Link {...projectEditorLink(project.slug, { branch: made.branch })} className={textLink}>
            {t("toolCode.toEditor", { branch: made.branch })}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <Field className="max-w-[24rem]">
        <FieldLabel htmlFor={`${id}-branch`}>{t("toolCode.branch")}</FieldLabel>
        <BranchSelect
          id={`${id}-branch`}
          value={branch}
          names={names}
          project={project}
          disabled={busy}
          onValueChange={setChosen}
        />
      </Field>
      {read.data !== undefined ? (
        <Compared
          key={branch}
          project={project}
          code={read.data}
          busy={busy}
          onBusy={onBusy}
          onMade={setMade}
        />
      ) : (
        <>
          {read.isError ? (
            <LoadError onRetry={() => void read.refetch()}>
              {t("toolCode.unreadable", { reason: repositoryRefusal(read.error) })}
            </LoadError>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {t("toolCode.reading")}
            </p>
          )}
        </>
      )}
    </>
  );
}

/** What the update changes, and its conflicts to settle; or why there is nothing to do. */
function Compared({
  project,
  code,
  busy,
  onBusy,
  onMade,
}: {
  project: Project;
  code: ToolCode;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  /** The branch is made, its request is not: what the dialog says from then on. */
  onMade: (made: UpdatedToolCode) => void;
}) {
  const { t } = useTranslation(["repository", "common"]);
  const canWrite = useCanWrite();
  const queryClient = useQueryClient();
  const id = useId();
  const [choices, setChoices] = useState<Choices>(new Map());
  const [failure, setFailure] = useState<string>();
  const { branch, conflicts, files, merge } = code;

  if (merge === null) {
    return (
      <>
        <p className="text-sm">
          {code.state === "foreign"
            ? t("toolCode.foreign", { branch })
            : t("toolCode.upToDate", { branch })}
        </p>
        {code.since !== null && (
          <p className="text-sm text-muted-foreground">
            <Trans
              t={t}
              i18nKey="toolCode.stakes.since"
              values={{ branch }}
              components={{
                when: <Time value={code.since} />,
                code: <code className="font-mono" />,
              }}
            />
          </p>
        )}
      </>
    );
  }

  const sides: ConflictSides = {
    source: { name: branch, mark: branch, title: t("toolCode.ofProject", { branch }) },
    target: { name: t("toolCode.version"), mark: TOOL_SIDE, title: t("toolCode.ofTool") },
  };
  const done = settledCount(conflicts, choices, sides);
  const ready = done === conflicts.length;

  const save = async () => {
    setFailure(undefined);
    onBusy(true);
    try {
      const made = await updateToolCode(project.id, {
        branch,
        head: code.head,
        ...merge,
        files: chosenFiles(conflicts, choices),
      });
      void queryClient.invalidateQueries({ queryKey: getGetRepositoryQueryKey(project.id) });
      onMade(made);
    } catch (error) {
      const problem = (error as { info?: { problem?: string } }).info?.problem;
      if (problem === "branch_moved") {
        setFailure(t("toolCode.moved", { branch }));
        void queryClient.invalidateQueries({
          queryKey: getReadToolCodeQueryKey(project.id, { branch }),
        });
      } else {
        setFailure(problem === "merge_conflict" ? t("conflicts.left") : repositoryRefusal(error));
      }
    } finally {
      onBusy(false);
    }
  };

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (ready && !busy) void save();
      }}
    >
      <Stakes code={code} />
      {files.total > 0 && (
        <details className="group rounded-lg border px-3 py-2 text-sm">
          <Summary className="rounded-sm py-1 font-medium pointer-coarse:min-h-11 pointer-coarse:items-center">
            {t("toolCode.files", { count: files.total })}
          </Summary>
          <ul className="mt-2 flex max-h-56 flex-col divide-y overflow-auto rounded-md border">
            {files.items.map((file) => (
              <li key={file.path} className="flex items-center justify-between gap-3 px-2.5 py-1.5">
                <span className="min-w-0 font-mono text-xs break-all">{file.path}</span>
                <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                  {t(`toolCode.status.${file.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {conflicts.length > 0 && (
        <section aria-labelledby={`${id}-conflicts`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 id={`${id}-conflicts`} className="text-base font-semibold">
              {t("toolCode.conflictsTitle")}
            </h3>
            <p role="status" className="text-sm text-muted-foreground">
              {t("conflicts.progress", { done, total: conflicts.length })}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {t("toolCode.conflicts", { count: conflicts.length })}
          </p>
          <ConflictFiles
            files={conflicts}
            sides={sides}
            choices={choices}
            onChoose={(file, choice) => setChoices((current) => withChoice(current, file, choice))}
            texts={(file) =>
              getReadToolCodeConflictQueryOptions(project.id, {
                branch,
                head: code.head,
                ...merge,
                path: file.path,
              })
            }
            locked={busy || !canWrite}
          />
        </section>
      )}
      {failure !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <WritersOnly>
        <div className="flex flex-wrap items-center justify-end gap-2 max-[30rem]:flex-col-reverse max-[30rem]:items-stretch">
          <Button type="submit" disabled={!ready || busy}>
            {busy ? t("toolCode.saving") : t("toolCode.save")}
          </Button>
        </div>
      </WritersOnly>
    </form>
  );
}

/**
 * What the update changes, by what the files are part of, since when the project has not had the
 * tool's code, and what taking it or not means for each (RG-4): read before the branch is made.
 */
function Stakes({ code }: { code: ToolCode }) {
  const { t } = useTranslation("repository");
  const impacts = impactsOf(code);
  const migrations = impacts.some(({ impact }) => impact === "migrations");
  const risky = code.conflicts.length > 0 || migrations;
  return (
    <section aria-label={t("toolCode.stakes.title")} className="flex flex-col gap-3">
      {code.since !== null && (
        <p className="text-sm text-muted-foreground">
          <Trans
            t={t}
            i18nKey="toolCode.stakes.since"
            values={{ branch: code.branch }}
            components={{ when: <Time value={code.since} />, code: <code className="font-mono" /> }}
          />
        </p>
      )}
      {risky && (
        <div role="note">
          <Consequence tone="warning" title={t("toolCode.stakes.riskTitle")}>
            {t(
              code.conflicts.length > 0 && migrations
                ? "toolCode.stakes.riskBoth"
                : code.conflicts.length > 0
                  ? "toolCode.stakes.riskConflicts"
                  : "toolCode.stakes.riskMigrations",
              { count: code.conflicts.length },
            )}
          </Consequence>
        </div>
      )}
      <h4 className="sr-only">{t("toolCode.stakes.title")}</h4>
      <div className="grid gap-2 @xl/page:grid-cols-2">
        {impacts.map(({ impact, count }) => (
          <div key={impact} className="min-w-0 rounded-lg border bg-muted/20 text-sm">
            <details className="group">
              <Summary className="rounded-lg px-3 py-2.5 font-medium pointer-coarse:min-h-11 pointer-coarse:items-center">
                <span className="min-w-0 flex-1">
                  {t(`toolCode.stakes.${impact}.name`, { count })}
                </span>
              </Summary>
              <div className="flex flex-col gap-2 border-t px-3 py-2.5">
                <p className="flex gap-2">
                  <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-status-completed" />
                  <span>
                    <span className="font-medium">{t("toolCode.stakes.take")}</span>{" "}
                    <span className="text-muted-foreground">
                      {t(`toolCode.stakes.${impact}.take`)}
                    </span>
                  </span>
                </p>
                <p className="flex gap-2">
                  <X aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>
                    <span className="font-medium">{t("toolCode.stakes.leave")}</span>{" "}
                    <span className="text-muted-foreground">
                      {t(`toolCode.stakes.${impact}.leave`)}
                    </span>
                  </span>
                </p>
              </div>
            </details>
          </div>
        ))}
      </div>
    </section>
  );
}
