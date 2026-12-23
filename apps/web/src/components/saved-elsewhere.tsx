import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { GitMerge, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { getReadDraftQueryKey, readDraft } from "#src/api/generated/api";
import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { LoadError } from "#src/components/load-state";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { type DiffLine, diffLines } from "#src/lib/editor/diff";
import { cn } from "#src/lib/utils";

/** As the other deletions draw their red button on a dialog, for the contrast of its text. */
const onDialog = "dark:bg-destructive/15 dark:hover:bg-destructive/25";

/** The changes of the draft saved elsewhere that the text here does not have. */
function Lines({ lines }: { lines: readonly DiffLine[] }) {
  const { t } = useTranslation("editor");
  return (
    <ul
      aria-label={t("elsewhere.lines")}
      className="max-h-40 shrink-0 overflow-auto rounded-lg border px-3 py-2 font-mono text-xs leading-5"
    >
      {lines.map((line, index) => (
        <li
          key={index}
          className={cn(
            "whitespace-pre",
            line.kind === "added" ? "text-status-completed" : "text-destructive",
          )}
        >
          {line.kind === "added" ? "+ " : "- "}
          {line.text}
        </li>
      ))}
    </ul>
  );
}

/**
 * What theirs changed in the committed file, less what mine changed the same way: what replacing
 * it loses. What only mine changed is no loss of theirs. Null: too different to compare.
 */
function lostLines(original: string, mine: string, theirs: string): DiffLine[] | null {
  const changes = diffLines(original, theirs);
  const here = diffLines(original, mine);
  if (changes === null || here === null) return null;
  const shared = new Map<string, number>();
  const keyOf = (line: DiffLine) => `${line.kind}:${line.text}`;
  for (const line of here) shared.set(keyOf(line), (shared.get(keyOf(line)) ?? 0) + 1);
  return changes.filter((line) => {
    if (line.kind === "same") return false;
    const left = shared.get(keyOf(line)) ?? 0;
    shared.set(keyOf(line), left - 1);
    return left <= 0;
  });
}

/**
 * The notice of a draft saved elsewhere (another tab, or another person) under a text typed here:
 * both put together, theirs taken, or this text kept, which is asked first and says what goes.
 */
export function SavedElsewhere({
  projectId,
  branch,
  path,
  updatedAt,
  original,
  mine,
  refused,
  merging,
  onMerge,
  onTake,
  onKeep,
}: {
  projectId: string;
  branch: string;
  path: string;
  /** When the draft was saved, as the list says it: it is read again when this moves. */
  updatedAt: string | undefined;
  /** The file of the last commit, empty when it has none. */
  original: string;
  /** The text typed here. */
  mine: string;
  /** Whether a save of this text was refused: nothing of it is on the server. */
  refused: boolean;
  merging: boolean;
  onMerge: (theirs: string) => void;
  onTake: () => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation(["editor", "common", "shell"]);
  const [asked, setAsked] = useState(false);
  // Beside the draft the pane shows, which stays the one this text was typed over.
  const theirs = useQuery({
    queryKey: [...getReadDraftQueryKey(projectId, { branch, path }), "elsewhere", updatedAt],
    queryFn: () => readDraft(projectId, { branch, path }),
    retry: false,
  });
  // Null: theirs deletes the file, with which no text is merged.
  const text = theirs.data?.content;
  const mergeable = typeof text === "string" && theirs.data?.encoding === "utf-8";
  const lines = typeof text === "string" ? lostLines(original, mine, text) : null;
  const read = theirs.data !== undefined;
  const added = lines?.filter((line) => line.kind === "added").length ?? 0;
  const removed = (lines?.length ?? 0) - added;
  const when = theirs.data?.updatedAt ?? updatedAt;
  // Who saved theirs: named when it is someone else, "you" from another tab, else nobody.
  const name = theirs.data?.savedByName ?? undefined;
  const who = name === undefined ? "unknown" : theirs.data?.savedByMe === true ? "self" : "other";
  const said = {
    unknown: refused ? "elsewhere.refusedWhen" : "elsewhere.savedWhen",
    self: refused ? "elsewhere.refusedSelf" : "elsewhere.savedSelf",
    other: refused ? "elsewhere.refusedBy" : "elsewhere.savedBy",
  } as const;
  const of = who === "other" ? "Of" : "";
  const merge = () => {
    setAsked(false);
    if (mergeable) onMerge(text);
  };
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>
        {when === undefined ? (
          t(refused ? "elsewhere.refused" : "elsewhere.saved")
        ) : (
          <Trans
            t={t}
            i18nKey={said[who]}
            values={{ name }}
            components={{ when: <Time value={when} /> }}
          />
        )}
      </span>
      {text !== null && (
        <Button size="sm" disabled={!mergeable || merging} onClick={merge}>
          <GitMerge aria-hidden /> {t("elsewhere.merge")}
        </Button>
      )}
      <Button size="sm" variant="outline" onClick={onTake}>
        <RefreshCw aria-hidden /> {t(`elsewhere.take${of}`, { name })}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsked(true)}>
        {t("elsewhere.keep")}
      </Button>
      <DialogShell
        alert
        open={asked}
        onOpenChange={setAsked}
        className="flex max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),32rem)] flex-col gap-4 p-5"
      >
        <ConfirmHeading title={t(`elsewhere.title${of}`, { name })} target={path} />
        {theirs.isError && !read ? (
          <LoadError onRetry={() => theirs.refetch()}>{t("elsewhere.unread")}</LoadError>
        ) : !read ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("elsewhere.reading")}
          </p>
        ) : (
          <Consequences>
            <Consequence tone="lost" title={t(`elsewhere.lost${of}`, { name })}>
              {text === null
                ? t("elsewhere.lostDeletion")
                : lines === null
                  ? t("elsewhere.lostUnknown")
                  : lines.length === 0
                    ? t("elsewhere.lostNothing")
                    : t("elsewhere.lostLines", {
                        added: t("elsewhere.added", { count: added }),
                        removed: t("elsewhere.removed", { count: removed }),
                      })}
            </Consequence>
            {lines !== null && lines.length > 0 && <Lines lines={lines} />}
            <Consequence tone="warning" title={t("elsewhere.toKnow")}>
              {t(`elsewhere.theirEditor${of}`, { name })}
            </Consequence>
            <Consequence tone="kept" title={t("elsewhere.stays")}>
              {t("elsewhere.committed")}
            </Consequence>
          </Consequences>
        )}
        <ConfirmActions>
          <Dialog.Close render={<Button variant="ghost" />}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          {text !== null && (
            <Button variant="outline" disabled={!mergeable || merging} onClick={merge}>
              <GitMerge aria-hidden /> {t("elsewhere.merge")}
            </Button>
          )}
          <Button
            variant="destructive"
            className={onDialog}
            // Nothing is replaced that could not be shown.
            disabled={!read}
            onClick={() => {
              setAsked(false);
              onKeep();
            }}
          >
            <Trash2 aria-hidden /> {t(`elsewhere.replace${of}`, { name })}
          </Button>
        </ConfirmActions>
      </DialogShell>
    </span>
  );
}
