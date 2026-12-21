import { TOOL_SIDE } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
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
import {
  type Choices,
  chosenFiles,
  CommitAuthorFields,
  ConflictFiles,
  type ConflictSides,
  isSigned,
  settledCount,
  withChoice,
} from "#src/components/conflict-files";
import { LoadError, QueryState } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { Summary } from "#src/components/ui/disclosure";
import { Field, FieldLabel } from "#src/components/ui/field";
import { Select } from "#src/components/ui/select";
import { textLink } from "#src/components/ui/text-link";
import { impactsOf } from "#src/lib/data/tool-code-impact";
import { projectEditorLink } from "#src/lib/links";
import { setPreferences, usePreference } from "#src/lib/preferences";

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
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-base font-semibold">
          {t("toolCode.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("toolCode.hint")}</p>
        <p className="text-sm text-muted-foreground">{t("toolCode.description")}</p>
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
        <Select
          id={`${id}-branch`}
          value={branch}
          className="font-mono"
          disabled={busy}
          onChange={(event) => setChosen(event.target.value)}
        >
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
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
  const queryClient = useQueryClient();
  const savedAuthor = usePreference((preferences) => preferences.author);
  const [author, setAuthor] = useState(savedAuthor);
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
  const ready = done === conflicts.length && isSigned(author);

  const save = async () => {
    setFailure(undefined);
    onBusy(true);
    setPreferences({ author });
    try {
      const made = await updateToolCode(project.id, {
        branch,
        head: code.head,
        ...merge,
        author,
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
          <Summary className="rounded-sm font-medium pointer-coarse:min-h-11 pointer-coarse:items-center">
            {t("toolCode.files", { count: files.total })}
          </Summary>
          <ul className="mt-2 flex max-h-48 flex-col gap-1 overflow-auto">
            {files.items.map((file) => (
              <li key={file.path} className="flex justify-between gap-3">
                <span className="min-w-0 font-mono text-xs break-all">{file.path}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t(`toolCode.status.${file.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {conflicts.length > 0 && (
        <>
          <p className="text-sm">{t("toolCode.conflicts", { count: conflicts.length })}</p>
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
            locked={busy}
          />
        </>
      )}
      {!isSigned(savedAuthor) && <CommitAuthorFields author={author} onChange={setAuthor} />}
      {failure !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 max-[30rem]:flex-col-reverse max-[30rem]:items-stretch">
        {conflicts.length > 0 && (
          <p role="status" className="mr-auto text-sm text-muted-foreground">
            {t("conflicts.progress", { done, total: conflicts.length })}
          </p>
        )}
        <Button type="submit" disabled={!ready || busy}>
          {busy ? t("toolCode.saving") : t("toolCode.save")}
        </Button>
      </div>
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
  return (
    <section
      aria-label={t("toolCode.stakes.title")}
      className="flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm"
    >
      <h4 className="font-medium">{t("toolCode.stakes.title")}</h4>
      {code.since !== null && (
        <p className="text-muted-foreground">
          <Trans
            t={t}
            i18nKey="toolCode.stakes.since"
            values={{ branch: code.branch }}
            components={{ when: <Time value={code.since} />, code: <code className="font-mono" /> }}
          />
        </p>
      )}
      <div className="flex flex-col gap-2">
        {impacts.map(({ impact, count }) => (
          <p key={impact} className="flex flex-col gap-0.5">
            <span className="font-medium">{t(`toolCode.stakes.${impact}.name`, { count })}</span>
            <span className="text-muted-foreground">
              {t("toolCode.stakes.take")} {t(`toolCode.stakes.${impact}.take`)}
            </span>
            <span className="text-muted-foreground">
              {t("toolCode.stakes.leave")} {t(`toolCode.stakes.${impact}.leave`)}
            </span>
          </p>
        ))}
      </div>
      {(code.conflicts.length > 0 || migrations) && (
        <p role="note">
          {t(
            code.conflicts.length > 0 && migrations
              ? "toolCode.stakes.riskBoth"
              : code.conflicts.length > 0
                ? "toolCode.stakes.riskConflicts"
                : "toolCode.stakes.riskMigrations",
            { count: code.conflicts.length },
          )}
        </p>
      )}
    </section>
  );
}
