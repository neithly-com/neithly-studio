import { Checkbox } from "@base-ui/react/checkbox";
import { Dialog } from "@base-ui/react/dialog";
import {
  importTargets,
  kindOfPath,
  keepVersion,
  namesFile,
  readsImports,
  versionRaise,
} from "@repo/element-index";
import {
  bytesOfBase64,
  type CommitConvention,
  commitDraftsSchema,
  findSecrets,
  commitTitleProblem,
} from "@repo/schemas";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GitCommitHorizontal,
  SquarePen,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation, Trans } from "react-i18next";

import {
  commitDrafts,
  discardDraft,
  getReadDraftQueryOptions,
  getReadRepositoryFileQueryOptions,
  useGetRepository,
  useReadElementIndex,
} from "#src/api/generated/api";
import type { Draft, Drafts, DraftsDraftsItem, Project } from "#src/api/generated/api.schemas";
import { CommitChecksPanel, useCommitChecks } from "#src/components/commit-checks";
import { CommitFiles } from "#src/components/commit-files";
import { agreementTo, DataChanges, loses, useDataChanges } from "#src/components/data-changes";
import { DeletionWaits } from "#src/components/deletion-plan";
import { DiffTable } from "#src/components/diff-table";
import { FormError } from "#src/components/form";
import { GiveUpDraftDialog } from "#src/components/give-up-draft-dialog";
import { LoadError } from "#src/components/load-state";
import { saveCreation, settledFile } from "#src/components/new-element";
import { readDevAgain } from "#src/components/plan-follows-dev";
import { repositoryRefusal } from "#src/components/repository-settings";
import { StrandedRuns, useStranded } from "#src/components/stranded-runs";
import { Button } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { textLink } from "#src/components/ui/text-link";
import { Textarea } from "#src/components/ui/textarea";
import { LANGUAGE_IDS } from "#src/components/use-language-server";
import { i18n } from "#src/i18n/i18n";
import { readApplicationsAgain } from "#src/lib/applications-read";
import { fieldErrors } from "#src/lib/data/field-errors";
import { changeGroups } from "#src/lib/editor/change-groups";
import { type DiffLine, diffLines } from "#src/lib/editor/diff";
import { draftQueue } from "#src/lib/editor/draft-queue";
import { fileName, folderOf, languageOf } from "#src/lib/editor/files";
import type { LanguageServerClient, LanguageServerStatus } from "#src/lib/editor/language-server";
import { sizeOf, listOf } from "#src/lib/format";
import { versionsHelpLink } from "#src/lib/links";
import { announce } from "#src/lib/ui/announce";
import { saidText } from "#src/lib/ui/said";

/** A draft's text against the one it was compared with: its lines, null when too many differ. */
interface Compared {
  before: string;
  after: string;
  lines: DiffLine[] | null;
}

/**
 * The comparisons made, by the draft as the query gives it: the same object until it is read again
 * with another text. Each is made once, not at each render of the dialog (a letter of the message).
 */
const compared = new WeakMap<Draft, Compared>();

/** The comparison of a draft with `before`: the one made already, or a new one if `make`. */
function compare(draft: Draft, before: string, make: boolean) {
  const kept = compared.get(draft);
  if (kept?.before === before) return kept;
  if (!make) return undefined;
  const after = draft.content ?? "";
  const lines = diffLines(before, after);
  const made: Compared = { before, after, lines };
  compared.set(draft, made);
  return made;
}

/** What the files read import, by the read itself: parsed once, not at each letter of the message. */
const imported = new WeakMap<object, string[]>();

/** Whether a file, as it was read, imports the one at `target`. */
function importsFile(path: string, file: { content: string | null } | undefined, target: string) {
  if (!file || file.content === null || !readsImports(path)) return false;
  const targets = imported.get(file) ?? importTargets(path, file.content);
  imported.set(file, targets);
  return targets.some((named) => namesFile(named, target));
}

/** What the dialog shows of a draft: never « reading » for what will not come. */
type Changes =
  | { state: "loading" }
  | { state: "failed"; error: unknown; retry: () => void }
  /** The draft is no longer there, or the file it changes is no longer on the branch. */
  | { state: "gone"; what: "draft" | "file" }
  | { state: "binary"; size: number }
  | ({ state: "diff" } & Compared);

const statusOf = (error: unknown) => (error as { status?: number } | null)?.status;

/** Why the server refused the commit, in the words of the dialog. */
function commitRefusal(error: unknown) {
  const problem = (error as { info?: { problem?: string } }).info?.problem;
  if (problem === "draft_stale") {
    return i18n.t("editor:commit.refused.stale");
  }
  if (problem === "draft_conflicts") {
    return i18n.t("editor:commit.refused.conflicts");
  }
  if (problem === "branch_moved") {
    return i18n.t("editor:commit.refused.moved");
  }
  if (problem === "secrets_found") {
    return i18n.t("editor:commit.refused.secrets");
  }
  if (problem === "draft_ignored") {
    const paths = (error as { info?: { paths?: string[] } }).info?.paths ?? [];
    return i18n.t("editor:commit.refused.ignored", { count: paths.length, files: listOf(paths) });
  }
  return repositoryRefusal(error);
}

/**
 * The drafts of a branch, to commit (ADR 0019): each with what it changes, checked or not, given
 * up one by one; a message, and the commit, signed by the account. A draft the branch
 * went past, or that holds conflicts, waits for its merge in the editor.
 */
export function ChangesDialog({
  project,
  branch,
  drafts,
  open,
  onOpenChange,
  onOpenFile,
  onDiscarded,
  giveUpNew,
  languageServer,
  typeStatus,
  onRetryTypeChecks,
  moduleDue = false,
}: {
  project: Project;
  branch: string;
  drafts: Drafts;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenFile: (path: string, at?: { line: number; character: number }) => void;
  /** A draft given up here: the editor shows its file as read again. */
  onDiscarded: (path: string) => void;
  /**
   * What gives up the draft of a new file with what its creation wrote in other files; undefined
   * for a draft that is given up as it is.
   */
  giveUpNew?: ((path: string) => (() => Promise<void>) | undefined) | undefined;
  /** The branch's TypeScript: each file of the commit is asked, opened or not. */
  languageServer?: LanguageServerClient | null | undefined;
  /**
   * What the language server says of itself: « no error » is only told once it is ready, or the
   * row would assure a clean commit before TypeScript has looked.
   */
  typeStatus?: LanguageServerStatus | undefined;
  /** Connects the language server again; `true` for the install that failed. */
  onRetryTypeChecks?: (again: boolean) => void;
  /**
   * An install is still due for what TypeScript reads (H1): « Cannot find module » for a package is
   * then no error of the code, and is neither counted nor said to fail the checks.
   */
  moduleDue?: boolean;
}) {
  const { t } = useTranslation(["editor", "common", "requests"]);
  const queryClient = useQueryClient();
  const id = useId();
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string>();
  const [message, setMessage] = useState("");
  // The convention of the titles of commits of the project (ADR 0020), checked before the server.
  const convention = (useGetRepository(project.id).data?.commitConvention ?? {
    kind: "none",
  }) as CommitConvention;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  /** The file whose change « Abandonner ce changement » asks about. */
  const [givingUp, setGivingUp] = useState<string>();
  const [sending, setSending] = useState(false);
  // While « Garder l'ancien code » writes its drafts.
  const [keepingCode, setKeepingCode] = useState(false);
  // What the person agreed to lose, as it was said: asked again once something else goes.
  const [agreed, setAgreed] = useState<string>();
  // The same for the possible secrets: another file in the list asks again.
  const [secretsAgreed, setSecretsAgreed] = useState<string>();

  const ready = (draft: DraftsDraftsItem) => !draft.stale && !draft.conflicted;
  const checked = drafts.drafts.filter((draft) => ready(draft) && !unchecked.has(draft.path));
  // What each draft changes: its text against the file at the head of the branch.
  const draftTexts = useQueries({
    queries: drafts.drafts.map((draft) =>
      getReadDraftQueryOptions(
        project.id,
        { branch, path: draft.path },
        { query: { enabled: open } },
      ),
    ),
  });
  const fileTexts = useQueries({
    queries: drafts.drafts.map((draft) =>
      getReadRepositoryFileQueryOptions(
        project.id,
        { branch, path: draft.path },
        { query: { enabled: open && draft.kind !== "added", retry: false } },
      ),
    ),
  });
  // Once per render, for the list and for the diff shown; while closed (as it fades out), only
  // those made already.
  const changes = drafts.drafts.map((draft, index): Changes => {
    const drafted = draftTexts[index]!;
    const file = fileTexts[index]!;
    if (drafted.data === undefined) {
      if (!drafted.isError) return { state: "loading" };
      return statusOf(drafted.error) === 404
        ? { state: "gone", what: "draft" }
        : { state: "failed", error: drafted.error, retry: () => void drafted.refetch() };
    }
    // Bytes in base64 (an image replaced, a binary file moved): no lines to compare.
    if (drafted.data.encoding === "base64") {
      return { state: "binary", size: bytesOfBase64(drafted.data.content ?? "") };
    }
    let before = "";
    if (draft.kind !== "added") {
      if (file.data === undefined) {
        if (!file.isError) return { state: "loading" };
        return statusOf(file.error) === 404
          ? { state: "gone", what: "file" }
          : { state: "failed", error: file.error, retry: () => void file.refetch() };
      }
      if (file.data.encoding === "binary" || file.data.content === null) {
        return { state: "binary", size: file.data.size };
      }
      before = file.data.content;
    }
    const made = compare(drafted.data, before, open);
    return made ? { state: "diff", ...made } : { state: "loading" };
  });

  // The drafts of code as `useDraftsInServer` tells them to TypeScript.
  const imported = drafts.drafts.flatMap((draft, position) =>
    LANGUAGE_IDS[languageOf(draft.path)] !== undefined &&
    draft.encoding === "utf-8" &&
    draft.kind !== "deleted"
      ? [draftTexts[position]!]
      : [],
  );
  const checks = useCommitChecks({
    projectId: project.id,
    branch,
    files: drafts.drafts.flatMap((draft, position) => {
      if (!checked.includes(draft)) return [];
      const query = draftTexts[position];
      const read = query?.data;
      // A draft that cannot be read has no text to wait for.
      const text =
        read === undefined && query?.isError
          ? null
          : read?.encoding === "base64"
            ? null
            : read?.content;
      return [{ path: draft.path, text, updatedAt: draft.updatedAt }];
    }),
    removed: drafts.drafts.flatMap((draft, position) => {
      const before = fileTexts[position]?.data;
      return draft.kind === "deleted" && checked.includes(draft) && before?.encoding === "utf-8"
        ? [{ path: draft.path, before: before.content ?? "" }]
        : [];
    }),
    told: {
      state: imported.some((query) => query.data === undefined && query.isError)
        ? "failed"
        : imported.some((query) => query.data === undefined)
          ? "loading"
          : "read",
      stamp: [
        drafts.head,
        ...drafts.drafts.map((draft) => `${draft.path}@${draft.updatedAt}`),
        ...imported.map((query) => query.data?.updatedAt),
      ].join(),
    },
    client: languageServer,
    status: typeStatus,
    moduleDue,
    open,
  });

  // By folder, in the order the list shows them: that of « previous » and « next » too.
  const groups = changeGroups(drafts.drafts);
  const listed = groups.flatMap((group) => group.files.map((file) => file.item));
  const shown = listed.find((draft) => draft.path === selected) ?? listed[0];
  // Folders folded or unfolded by hand; the others open on what needs a look.
  const [unfolded, setUnfolded] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isOpen = (folder: string) =>
    unfolded.get(folder) ??
    groups
      .find((group) => group.folder === folder)!
      .files.some(
        ({ item }) =>
          item === shown ||
          !ready(item) ||
          checks.errors.has(item.path) ||
          checks.references.some((one) => one.path === item.path),
      );
  const openFolders = (folders: readonly string[], open: boolean) =>
    setUnfolded((current) => {
      const next = new Map(current);
      for (const folder of folders) next.set(folder, open);
      return next;
    });
  const show = (path: string | undefined) => {
    setSelected(path);
    const holds = (file: string | undefined) =>
      groups.find(({ files }) => files.some(({ item }) => item.path === file))?.folder;
    // The folder left stays as it was: open only for the file shown, it would fold under the
    // pointer.
    const left = holds(shown?.path);
    const next = holds(path);
    openFolders(
      [
        ...(left !== undefined && isOpen(left) ? [left] : []),
        ...(next === undefined ? [] : [next]),
      ],
      true,
    );
  };

  // The files left out that those checked cannot do without: a new one they import, or one that
  // still imports a file deleted here. The commit would break the branch (test of 2026-12-15, K8).
  const missing = drafts.drafts.flatMap((draft, position) => {
    if (checked.includes(draft)) return [];
    const isNew = draft.kind === "added";
    const before = fileTexts[position]?.data;
    const others = drafts.drafts.flatMap((other, at) => {
      if (!checked.includes(other)) return [];
      const needs = isNew
        ? draftTexts[at]?.data?.encoding === "utf-8" &&
          importsFile(other.path, draftTexts[at].data, draft.path)
        : other.kind === "deleted" &&
          before?.encoding === "utf-8" &&
          importsFile(draft.path, before, other.path);
      return needs ? [fileName(other.path)] : [];
    });
    return others.length > 0 ? [{ path: draft.path, isNew, others, draft }] : [];
  });

  // The durable workflows whose change breaks their runs under way (ADR 0022): the commit keeps
  // their old code beside them and raises their version, as said before it is made.
  const raises = drafts.drafts.flatMap((draft, position) => {
    const found = changes[position];
    if (draft.kind !== "modified" || found?.state !== "diff" || !checked.includes(draft)) return [];
    const raise = versionRaise({ path: draft.path, before: found.before, after: found.after });
    return raise ? [{ ...raise, path: draft.path, before: found.before }] : [];
  });
  // The modules of the branch's workflows: where a kept version is listed.
  const elementIndex = useReadElementIndex(
    project.id,
    { branch },
    { query: { enabled: open && raises.length > 0, staleTime: 30_000 } },
  );
  const stranded = useStranded({
    project,
    branch,
    drafts: drafts.drafts,
    checked,
    raised: raises.map((raise) => raise.path),
    enabled: open,
  });

  // Dev, when it runs this branch: the commit deploys it, and its migration is applied at once.
  const dev = project.environments.find(
    (environment) => environment.deployedByTool && (environment.branch ?? "dev") === branch,
  );
  const data = useDataChanges(
    project.id,
    dev,
    drafts.drafts.flatMap((draft, position) => {
      const found = changes[position];
      return checked.includes(draft) && found?.state === "diff"
        ? [
            {
              path: draft.path,
              before: found.before,
              after: found.after,
              renames: draftTexts[position]?.data?.renames ?? [],
            },
          ]
        : [];
    }),
    open,
  );
  // What of the commit looks like a secret (the server looks again, and refuses without
  // `acceptSecrets`): said before the click, with what the person has ticked.
  const secrets = findSecrets(
    drafts.drafts.flatMap((draft, position) => {
      const read = draftTexts[position]?.data;
      return checked.includes(draft) && read?.encoding === "utf-8" && read.content != null
        ? [{ path: draft.path, text: read.content }]
        : [];
    }),
  );
  const secretsNow = JSON.stringify(secrets.map(({ path, line, kind }) => [path, line, kind]));
  // What a table not read yet would lose is not known: the commit waits for it.
  const tablesReading = drafts.drafts.some(
    (draft, position) =>
      checked.includes(draft) &&
      kindOfPath(draft.path) === "table" &&
      changes[position]?.state === "loading",
  );
  // On another branch nothing is lost yet: its merge says it again, before it is made.
  const lost = dev ? data.filter(loses) : [];
  const lostNow = JSON.stringify(lost.map(({ table, column, loss }) => [table, column, loss]));

  /**
   * Writes, as drafts, what each raise keeps: the old code, the new number, the module. Gives the
   * paths to commit with them, or a failure that stops the commit.
   */
  const keepVersions = async (): Promise<{ paths: string[] } | { failure: string }> => {
    const paths: string[] = [];
    for (const raise of raises) {
      const workflow = elementIndex.data?.elements.find(
        (element) => element.kind === "workflow" && element.path === raise.path,
      );
      const modulePath = workflow?.kind === "workflow" ? workflow.modules?.[0] : undefined;
      if (modulePath === undefined) {
        return {
          failure: elementIndex.data
            ? t("commit.noModule", { path: raise.path, version: raise.kept })
            : t("commit.modulesReading"),
        };
      }
      const moduleSettled = await settledFile(project.id, branch, modulePath);
      if ("failure" in moduleSettled) return moduleSettled;
      const workflowSettled = await settledFile(project.id, branch, raise.path);
      if ("failure" in workflowSettled) return workflowSettled;
      const moduleNow = moduleSettled.shown;
      const workflowNow = workflowSettled.shown;
      if (!moduleNow || !workflowNow) {
        return {
          failure: t("commit.unread", { path: moduleNow ? raise.path : modulePath }),
        };
      }
      const kept = keepVersion({
        path: raise.path,
        before: raise.before,
        after: workflowNow.text,
        module: { path: modulePath, text: moduleNow.text },
      });
      if (kept === undefined) continue;
      if ("refused" in kept) return { failure: kept.refused };
      await saveCreation({
        projectId: project.id,
        branch,
        drafts,
        files: kept.files,
        read: new Map([
          [modulePath, moduleNow],
          [raise.path, workflowNow],
        ]),
        queryClient,
      });
      paths.push(...kept.files.map((file) => file.path));
    }
    return { paths };
  };

  // Everything read of the repository may have changed: its branches, its files, its drafts.
  const refresh = () =>
    void queryClient.invalidateQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === "string" &&
        query.queryKey[0].includes(`/projects/${project.id}/repository`),
    });

  const giveUp = async (path: string) => {
    setFailure(undefined);
    try {
      const undoCreation = giveUpNew?.(path);
      if (undoCreation) {
        await undoCreation();
        refresh();
        if (drafts.drafts.every((draft) => draft.path === path)) onOpenChange(false);
        return;
      }
      // After a save of the editor on its way, and in place of one that waits.
      const ran = await draftQueue(project.id, branch, path).giveUp(() =>
        discardDraft(project.id, { branch, path }),
      );
      refresh();
      if (ran) onDiscarded(path);
      // Nothing left to commit: the dialog has nothing to show.
      if (drafts.drafts.every((draft) => draft.path === path)) onOpenChange(false);
    } catch (error) {
      setFailure(error instanceof DeletionWaits ? error.message : repositoryRefusal(error));
    }
  };

  const commit = async () => {
    setFailure(undefined);
    const parsed = commitDraftsSchema.safeParse({
      branch,
      message,
      paths: checked.map((draft) => draft.path),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    const titleProblem = commitTitleProblem(parsed.data.message, convention);
    if (titleProblem !== undefined) {
      setErrors({ message: titleProblem });
      return;
    }
    if (lost.length > 0 && agreed !== lostNow) {
      setErrors({ lost: t("commit.data.agreeFirst") });
      return;
    }
    setErrors({});
    setSending(true);
    try {
      const keeping = await keepVersions();
      if ("failure" in keeping) {
        setFailure(keeping.failure);
        refresh();
        return;
      }
      const done = await commitDrafts(project.id, {
        ...parsed.data,
        // The button waits for the box while something looks like a secret, so sent as soon as there
        // is one; the server asks again by itself if what it finds differs.
        ...(secrets.length > 0 && { acceptSecrets: true }),
        paths: [...new Set([...parsed.data.paths, ...keeping.paths])],
      });
      announce(
        i18n.t(done.pushed ? "editor:commit.donePushed" : "editor:commit.done", {
          count: done.committed.length,
          branch,
          commit: done.commit.slice(0, 7),
        }),
      );
      if (done.committed.some((path) => /^apps\/[^/]+\/package\.json$/.test(path))) {
        void readApplicationsAgain(queryClient, project.id);
      }
      readDevAgain(queryClient, project);
      setMessage("");
      // What was left out of this commit is what the next one is for.
      setUnchecked(new Set());
      refresh();
      onOpenChange(false);
    } catch (error) {
      setFailure(commitRefusal(error));
      refresh();
    } finally {
      setSending(false);
    }
  };

  const index = shown ? listed.indexOf(shown) : -1;
  const diff = shown ? changes[drafts.drafts.indexOf(shown)] : undefined;
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
      className="flex h-[min(calc(100dvh-2rem),52rem)] w-[min(calc(100vw-2rem),72rem)] max-w-none flex-col gap-4 p-5"
    >
      <div className="flex flex-col gap-1">
        <Dialog.Title className="text-base font-semibold">
          <Trans
            t={t}
            i18nKey="commit.title"
            values={{ branch }}
            components={{ code: <code className="font-mono" /> }}
          />
        </Dialog.Title>
        <Dialog.Description className="text-sm text-muted-foreground">
          {drafts.drafts.length === 0
            ? t("commit.noDrafts")
            : t("commit.hint", { count: drafts.drafts.length })}
        </Dialog.Description>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
        <CommitFiles
          id={id}
          groups={groups}
          isOpen={isOpen}
          onOpen={openFolders}
          shown={shown?.path}
          onShow={show}
          isChecked={(path) => checked.some((draft) => draft.path === path)}
          onCheck={(path, on) =>
            setUnchecked((current) => {
              const next = new Set(current);
              if (on) next.delete(path);
              else next.add(path);
              return next;
            })
          }
          errorsOf={(path) => checks.errors.get(path)?.length ?? 0}
        />

        <section
          aria-label={t("commit.differences")}
          className="flex min-h-0 flex-col rounded-lg border"
        >
          {shown && (
            <div className="flex items-center gap-1 border-b px-3 py-1.5">
              <CutText className="min-w-0 flex-1 truncate font-mono text-xs" title={shown.path}>
                <span className="text-muted-foreground">{folderOf(shown.path)}</span>
                {folderOf(shown.path) !== "" && <span className="text-muted-foreground">/</span>}
                <span className="font-medium">{fileName(shown.path)}</span>
              </CutText>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {t("commit.position", { current: index + 1, total: drafts.drafts.length })}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                className="hit-area"
                aria-label={t("commit.previous")}
                title={t("commit.previous")}
                disabled={index <= 0}
                onClick={() => show(listed[index - 1]?.path)}
              >
                <ArrowLeft aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                className="hit-area"
                aria-label={t("commit.next")}
                title={t("commit.next")}
                disabled={index >= listed.length - 1}
                onClick={() => show(listed[index + 1]?.path)}
              >
                <ArrowRight aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                className="hit-area"
                aria-label={t("common:actions.openInEditor")}
                title={t("common:actions.openInEditor")}
                onClick={() => onOpenFile(shown.path)}
              >
                <SquarePen aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setGivingUp(shown.path)}>
                <Undo2 aria-hidden /> {t("commit.discard")}
              </Button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-auto font-mono text-xs leading-5">
            {shown === undefined || diff === undefined ? null : diff.state === "loading" ? (
              <p className="p-3 font-sans text-sm text-muted-foreground">
                {t("requests:files.reading")}
              </p>
            ) : diff.state === "failed" ? (
              <div className="p-3 font-sans text-sm">
                <LoadError onRetry={diff.retry}>
                  {t("requests:files.unread", { reason: repositoryRefusal(diff.error) })}
                </LoadError>
              </div>
            ) : diff.state === "gone" ? (
              <p className="p-3 font-sans text-sm">
                {diff.what === "draft" ? t("commit.draftGone") : t("commit.fileGone", { branch })}
              </p>
            ) : diff.state === "binary" ? (
              <p className="p-3 font-sans text-sm">
                {t("requests:files.binary", { size: sizeOf(diff.size) })}
              </p>
            ) : diff.lines === null ? (
              <p className="p-3 font-sans text-sm">{t("requests:files.tooMany")}</p>
            ) : (
              <DiffTable path={shown.path} compared={diff} lines={diff.lines} />
            )}
          </div>
        </section>
      </div>

      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void commit();
        }}
      >
        <Field data-invalid={errors.message !== undefined}>
          <FieldLabel htmlFor={`${id}-message`}>{t("commit.message")}</FieldLabel>
          <Textarea
            id={`${id}-message`}
            value={message}
            rows={3}
            placeholder={t(
              convention.kind === "conventional" ? "commit.exampleConventional" : "commit.example",
            )}
            aria-invalid={errors.message !== undefined}
            aria-describedby={convention.kind === "none" ? undefined : `${id}-convention`}
            onChange={(event) => setMessage(event.target.value)}
          />
          {convention.kind !== "none" && (
            <FieldDescription id={`${id}-convention`}>
              {convention.kind === "conventional" ? (
                t("commit.conventional")
              ) : (
                <Trans
                  t={t}
                  i18nKey="commit.pattern"
                  values={{ pattern: convention.pattern }}
                  components={{ code: <code className="font-mono" /> }}
                />
              )}
            </FieldDescription>
          )}
          {errors.message !== undefined && <FieldError errors={[{ message: errors.message }]} />}
        </Field>
        {errors.paths !== undefined && (
          <p role="alert" className="text-sm text-destructive">
            {errors.paths}
          </p>
        )}
        {raises.length > 0 && (
          <div className="flex flex-col gap-1 text-sm">
            <ul aria-label={t("commit.versions")} className="flex flex-col gap-1">
              {raises.map((raise) => (
                <li
                  key={raise.path}
                  className="flex flex-col gap-1 rounded-lg bg-muted/60 px-3 py-2"
                >
                  <p>
                    <Trans
                      t={t}
                      i18nKey="commit.raise"
                      values={{ slug: raise.slug, version: raise.version }}
                      components={{ b: <span className="font-medium" /> }}
                    />
                  </p>
                  <ul className="list-disc ps-5 [&>li]:first-letter:uppercase">
                    {raise.reasons.map((reason) => (
                      <li key={reason.key + JSON.stringify(reason.values)}>{saidText(reason)}</li>
                    ))}
                  </ul>
                  <p className="text-muted-foreground">
                    <Trans
                      t={t}
                      i18nKey="commit.raiseKept"
                      values={{ file: fileName(raise.keptPath) }}
                      components={{ code: <code className="font-mono" /> }}
                    />
                  </p>
                </li>
              ))}
            </ul>
            <p>
              {/* In a tab of its own: the dialog and what it is about to commit stay. */}
              <Link {...versionsHelpLink()} target="_blank" className={textLink}>
                {t("commit.versionsHelp")}
              </Link>
            </p>
          </div>
        )}
        <CommitChecksPanel
          checks={checks}
          total={checked.length}
          onOpenFile={onOpenFile}
          onRetry={onRetryTypeChecks}
        />
        <StrandedRuns
          project={project}
          branch={branch}
          drafts={drafts}
          stranded={stranded}
          disabled={sending || keepingCode}
          onKeeping={setKeepingCode}
          onKept={(paths) => {
            setUnchecked(
              (current) => new Set([...current].filter((path) => !paths.includes(path))),
            );
            // The button goes with what it answered: the focus stays in the window.
            document.getElementById(`${id}-message`)?.focus();
          }}
        />
        {missing.length > 0 && (
          <div className="flex flex-col gap-1 rounded-lg bg-status-failed/12 px-3 py-2 text-sm">
            <ul aria-label={t("commit.missing")} className="flex flex-col gap-1">
              {missing.map(({ path, isNew, others, draft }) => (
                <li key={path} className="flex flex-wrap items-center gap-x-2">
                  <span>
                    <Trans
                      t={t}
                      i18nKey={isNew ? "commit.needed" : "commit.importing"}
                      count={others.length}
                      values={{ file: fileName(path), others: listOf(others) }}
                      components={{ b: <span className="font-medium" /> }}
                    />
                  </span>
                  {ready(draft) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      aria-label={t("commit.addNamed", { path })}
                      onClick={() => {
                        flushSync(() => {
                          setUnchecked((current) => {
                            const next = new Set(current);
                            next.delete(path);
                            return next;
                          });
                          // Its folder opens, to hold the focus.
                          show(path);
                        });
                        // This button goes: the focus stays in the dialog, on what it checked.
                        document.getElementById(`${id}-file-${path}`)?.focus();
                      }}
                    >
                      {t("commit.add")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">{t("commit.missingHint")}</p>
          </div>
        )}
        {data.length > 0 && <DataChanges changes={data} inDev={dev !== undefined} />}
        {lost.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="flex items-start gap-2 text-sm">
              <Checkbox.Root
                id={`${id}-lost`}
                checked={agreed === lostNow}
                aria-invalid={errors.lost !== undefined}
                aria-describedby={errors.lost === undefined ? undefined : `${id}-lost-error`}
                onCheckedChange={(next) => {
                  setAgreed(next ? lostNow : undefined);
                  setErrors(({ lost: _lost, ...others }) => others);
                }}
                className="hit-area mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-input data-[checked]:border-primary data-[checked]:bg-primary"
              >
                <Checkbox.Indicator className="text-primary-foreground">
                  <Check aria-hidden className="size-3" />
                </Checkbox.Indicator>
              </Checkbox.Root>
              <label htmlFor={`${id}-lost`}>{t(agreementTo(lost))}</label>
            </div>
            {errors.lost !== undefined && (
              <FieldError id={`${id}-lost-error`} errors={[{ message: errors.lost }]} />
            )}
          </div>
        )}
        {secrets.length > 0 && (
          <div className="flex flex-col gap-1 rounded-lg bg-status-failed/12 px-3 py-2 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <TriangleAlert aria-hidden className="size-4" />
              {t("commit.secrets.title")}
            </p>
            <ul aria-label={t("commit.secrets.title")} className="flex flex-col gap-1">
              {secrets.map(({ path, line, kind }) => (
                <li key={`${path}:${kind}`} className="flex flex-wrap items-center gap-x-2">
                  <code className="font-mono text-xs">{path}</code>
                  <span className="text-muted-foreground">
                    {t(`commit.secrets.kinds.${kind}`, { line })}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label={t("commit.secrets.untickNamed", { path })}
                    onClick={() => {
                      setUnchecked((current) => new Set(current).add(path));
                      setSecretsAgreed(undefined);
                    }}
                  >
                    {t("commit.secrets.untick")}
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">{t("commit.secrets.hint")}</p>
            <div className="flex items-start gap-2">
              <Checkbox.Root
                id={`${id}-secrets`}
                checked={secretsAgreed === secretsNow}
                onCheckedChange={(next) => setSecretsAgreed(next ? secretsNow : undefined)}
                className="hit-area mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-input data-[checked]:border-primary data-[checked]:bg-primary"
              >
                <Checkbox.Indicator className="text-primary-foreground">
                  <Check aria-hidden className="size-3" />
                </Checkbox.Indicator>
              </Checkbox.Root>
              <label htmlFor={`${id}-secrets`}>{t("commit.secrets.agree")}</label>
            </div>
          </div>
        )}
        <FormError message={failure} />
        <DialogActions>
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
            {t("common:actions.close")}
          </Dialog.Close>
          <Button
            type="submit"
            disabled={
              sending ||
              keepingCode ||
              checked.length === 0 ||
              tablesReading ||
              (secrets.length > 0 && secretsAgreed !== secretsNow)
            }
          >
            <GitCommitHorizontal aria-hidden />
            {sending
              ? t("commit.committing")
              : t(
                  checks.errors.size + checks.references.length + missing.length > 0 ||
                    stranded.some(({ left }) => left.length > 0) ||
                    data.some(({ rows }) => rows !== 0)
                    ? "commit.submitAnyway"
                    : "commit.submit",
                  { count: checked.length },
                )}
          </Button>
        </DialogActions>
      </form>
      {givingUp !== undefined && (
        <GiveUpDraftDialog
          file={fileName(givingUp)}
          open
          onOpenChange={() => setGivingUp(undefined)}
          onGiveUp={() => void giveUp(givingUp)}
        />
      )}
    </DialogShell>
  );
}
