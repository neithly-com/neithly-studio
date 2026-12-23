import {
  danglingReferences,
  declarationGaps,
  type IndexedTable,
  KEPT_VERSION,
  kindOfPath,
  type Problem,
  readFile,
  turnProblems,
} from "@repo/element-index";
import { useQueries } from "@tanstack/react-query";
import { CircleX, TriangleAlert } from "lucide-react";
import { Fragment, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { withKnownTrigger } from "#src/components/element-heading";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { errorsOf, type FileError } from "#src/components/language-server";
import { textLink } from "#src/components/ui/text-link";
import { LANGUAGE_IDS } from "#src/components/use-language-server";
import { fileName, languageOf } from "#src/lib/editor/files";
import type { LanguageServerClient, LanguageServerStatus } from "#src/lib/editor/language-server";
import { plainMessage } from "#src/lib/editor/typescript-messages";
import { saidText } from "#src/lib/ui/said";
import { cn } from "#src/lib/utils";

/** A file of the commit, with the text its draft would commit, undefined while it is not read. */
export interface Committed {
  path: string;
  /** Null: deleted, or no text. */
  text: string | null | undefined;
  /** When its draft was saved: its errors are asked again when any draft moved. */
  updatedAt: string;
}

/**
 * What TypeScript and the editor say of the files of a commit, each of them asked, whether an editor
 * showed it or not (G16, G17).
 */
export function useCommitChecks({
  projectId,
  branch,
  files,
  removed,
  told,
  client,
  status,
  moduleDue,
  open,
}: {
  projectId: string;
  branch: string;
  files: readonly Committed[];
  /** The files the commit deletes, as they were: what still points at them is said too. */
  removed: readonly { path: string; before: string }[];
  /**
   * The drafts of code of the branch, ticked or not, which the server reads the other files with:
   * asked before it has them all, its answer would be of the committed file, and kept.
   */
  told: { state: "loading" | "read" | "failed"; stamp: string };
  client: LanguageServerClient | null | undefined;
  status: LanguageServerStatus | undefined;
  /** An install is due: the unresolved packages are left out, as the badge of the editor does. */
  moduleDue: boolean;
  open: boolean;
}) {
  const index = useIndexWithDrafts(projectId, branch, { enabled: open });
  const code = files.filter(
    (file) => typeof file.text === "string" && LANGUAGE_IDS[languageOf(file.path)] !== undefined,
  );
  const ready = open && client != null && status === "ready" && told.state === "read";
  const asked = useQueries({
    queries: code.map((file) => ({
      queryKey: ["type-errors", projectId, branch, file.path, told.stamp],
      queryFn: async () => {
        // The drafts just read are told to the server by an effect of the editor, which runs
        // after this one in the same commit of React.
        await new Promise((resolve) => setTimeout(resolve));
        return (await errorsOf(client!, file.path)) ?? null;
      },
      enabled: ready,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 0,
    })),
  });
  const errors = new Map<string, FileError[]>(
    code.flatMap((file, position) => {
      const found = asked[position]?.data;
      // While an install is due, what TypeScript says of the files hangs on packages it has not
      // seen (H1): the commit window found 285 errors on a new project whose checks pass, the
      // unresolved `#src` imports and the missing types of Node among them, not only the packages.
      return found?.length && !moduleDue ? [[file.path, found]] : [];
    }),
  );
  const warnings = new Map<string, Problem[]>(
    files.flatMap((file) => {
      if (typeof file.text !== "string" || kindOfPath(file.path) === undefined) return [];
      const read = readFile(file.path, file.text);
      // As its pane reads it: the trigger of an event known from the branch.
      const workflow = read.elements
        .map((element) => withKnownTrigger(element, index.data))
        .find((element) => element.kind === "workflow");
      const found = [
        ...read.problems,
        ...(workflow?.kind === "workflow" && index.data !== undefined
          ? [
              ...declarationGaps(workflow).map((gap) => gap.problem),
              ...(KEPT_VERSION.test(file.path) ? [] : turnProblems(workflow, index.data.elements)),
            ]
          : []),
      ];
      const once = [...new Map(found.map((problem) => [saidText(problem), problem])).values()];
      return once.length > 0 ? [[file.path, once]] : [];
    }),
  );
  // What TypeScript says of the files of the commit only: a file it keeps, that still points at
  // a table it deletes, is none of them (scenario 13, R4).
  const gone = removed.flatMap((file) =>
    readFile(file.path, file.before).elements.filter(
      (element): element is IndexedTable => element.kind === "table",
    ),
  );
  const references = danglingReferences(
    gone,
    (index.data?.elements ?? []).filter(
      (element): element is IndexedTable =>
        element.kind === "table" && !removed.some((file) => file.path === element.path),
    ),
  );
  return {
    errors,
    warnings,
    references,
    state: stateOf(),
  };

  function stateOf() {
    // Said before anything else: a draft that cannot be read would else be waited for, for ever.
    if (told.state === "failed") return "unchecked";
    if (files.some((file) => file.text === undefined)) return "checking";
    // Nothing TypeScript reads: never said without an error.
    if (code.length === 0) return "noCode";
    if (status === "connecting" || status === "installing" || told.state === "loading") {
      return "checking";
    }
    if (!ready) return "unchecked";
    if (asked.some((query) => query.isPending)) return "checking";
    if (asked.some((query) => query.data === null)) return "unchecked";
    return moduleDue ? "installDue" : "checked";
  }
}

export type CommitChecks = ReturnType<typeof useCommitChecks>;

/** The errors, each with its file and line, the warnings by file, and what was looked at. */
export function CommitChecksPanel({
  checks,
  total,
  onOpenFile,
}: {
  checks: CommitChecks;
  /** The files of the commit. */
  total: number;
  onOpenFile: (path: string, at?: { line: number; character: number }) => void;
}) {
  const { t } = useTranslation("editor");
  const { errors, warnings, references, state } = checks;
  const typeCount = [...errors.values()].reduce((sum, found) => sum + found.length, 0);
  const errorCount = typeCount + references.length;
  const warningCount = [...warnings.values()].reduce((sum, found) => sum + found.length, 0);
  const said = errorCount + warningCount > 0;
  // One line tall until there is something to say, then tall for as long as the dialog is open:
  // the message above does not move when a file is left out or put back (point 52).
  const [tall, setTall] = useState(false);
  if (said && !tall) setTall(true);
  return (
    <div
      className={cn(
        "shrink-0 overflow-y-auto rounded-lg border px-3 py-2 text-sm",
        tall ? "h-36" : "h-10",
        errorCount > 0
          ? "border-status-failed/30 bg-status-failed/10"
          : warningCount > 0
            ? "border-status-waiting/30 bg-status-waiting/10"
            : "text-muted-foreground",
      )}
    >
      {errorCount > 0 && (
        <div className="flex flex-col gap-1">
          {typeCount > 0 && (
            <p className="flex items-center gap-2 font-medium text-status-failed">
              <CircleX aria-hidden className="size-4 shrink-0" />
              {total === 1
                ? t("commit.errorsInOne", { count: errorCount })
                : t("commit.errorsIn", { count: errorCount, files: errors.size, total })}
            </p>
          )}
          {references.length > 0 && (
            <p className="flex items-center gap-2 font-medium text-status-failed">
              <CircleX aria-hidden className="size-4 shrink-0" />
              {t("commit.referencesDeleted", { count: references.length })}
            </p>
          )}
          {references.length > 0 && (
            <ul aria-label={t("commit.referenceErrors")} className="flex flex-col text-xs">
              {references.map((reference) => (
                <li key={`${reference.path}:${reference.column}`} className="wrap-anywhere">
                  <button
                    type="button"
                    className={textLink}
                    onClick={() => onOpenFile(reference.path)}
                  >
                    {fileName(reference.path)}
                  </button>{" "}
                  <span className="text-muted-foreground">
                    {t("commit.pointsToDeleted", {
                      table: reference.table,
                      column: reference.column,
                      target: reference.target,
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {typeCount > 0 && (
            <ul aria-label={t("commit.typeErrors")} className="flex flex-col font-mono text-xs">
              {[...errors].flatMap(([path, found]) =>
                found.map((error, index) => (
                  <li key={`${path}:${index}`} className="wrap-anywhere">
                    <button
                      type="button"
                      className={textLink}
                      onClick={() => onOpenFile(path, error)}
                    >
                      {fileName(path)}:{error.line + 1}
                    </button>{" "}
                    <span className="text-muted-foreground">
                      {plainMessage(error.message) ?? error.message.split("\n")[0]}
                    </span>
                  </li>
                )),
              )}
            </ul>
          )}
        </div>
      )}
      {warningCount > 0 && (
        <p className={cn("flex items-start gap-2", errorCount > 0 && "mt-1.5")}>
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-status-waiting" />
          <span>
            <span className="text-status-waiting">
              {t("commit.warnings", { count: warningCount })}
            </span>{" "}
            {[...warnings.keys()].map((path, index) => (
              <Fragment key={path}>
                {index > 0 && ", "}
                <button type="button" className={textLink} onClick={() => onOpenFile(path)}>
                  {fileName(path)}
                </button>
              </Fragment>
            ))}
          </span>
        </p>
      )}
      {said ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          <Trans
            t={t}
            i18nKey={
              state === "checked"
                ? errorCount > 0
                  ? "commit.lookedErrors"
                  : "commit.looked"
                : state === "installDue"
                  ? "commit.installDue"
                  : state === "noCode"
                    ? "commit.noCode"
                    : state === "checking"
                      ? "commit.checking"
                      : "commit.notChecked"
            }
            count={total}
          />
        </p>
      ) : (
        <p className="truncate">
          {total === 0
            ? t("commit.noneChecked")
            : state === "checked"
              ? t("commit.noErrors", { count: total })
              : state === "installDue"
                ? t("commit.installDue")
                : state === "noCode"
                  ? t("commit.noCode")
                  : state === "checking"
                    ? t("commit.checking")
                    : t("commit.notChecked")}
        </p>
      )}
    </div>
  );
}
