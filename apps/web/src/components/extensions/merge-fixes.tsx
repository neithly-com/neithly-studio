import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  addProjectExtension,
  mergeBranches,
  previewProjectExtension,
  removeProjectExtension,
} from "#src/api/generated/api";
import type { ExtensionCheck, Project } from "#src/api/generated/api.schemas";
import { ResolveBranchConflicts } from "#src/components/branch-conflicts";
import { type FoldItem } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { answeredProblem } from "#src/lib/api-error";
import { logFailure } from "#src/lib/log-failure";

type Fix = ExtensionCheck["fixes"][number];

/** `neithly-com/basic-auth` as a person reads it: Basic Auth. */
const nameOf = (id: string) =>
  (id.split("/").pop() ?? id)
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/**
 * What settles a requirement that a missing extension breaks once two branches are merged
 * (mockup 7, ADR 0091; the button "Régler" of the line, #2311), written as drafts of the source
 * branch, never committed: "keep" puts the removed extension back; "remove also" first brings the
 * target into the source (the extension that needs it was added there), then writes the removal,
 * so the target is never broken in between. It gives the lines of the group to settle, and what
 * the window says once one is done.
 */
export function useMergeFixes({
  project,
  source,
  target,
  heads,
  fixes,
  focusAfter,
  onChanged,
}: {
  project: Project;
  source: string;
  target: string;
  /** The commits the comparison read, which a merge expects to find. */
  heads: { source: string; target: string | null };
  fixes: Fix[];
  focusAfter: RefObject<HTMLElement | null>;
  /** Something moved: the checks are read again. */
  onChanged: () => void;
}): { items: FoldItem[]; status: ReactNode } {
  const { t } = useTranslation("requests");
  const [unfolded, setUnfolded] = useState<string | undefined>();
  const [asking, setAsking] = useState<Fix | undefined>();
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState(false);
  const [said, setSaid] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | undefined>();

  const slugOf = (key: string) => key.split("--").pop() ?? key;

  async function keep(fix: Fix) {
    if (fix.keep === null) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const body = { branch: source, apps: fix.keep.apps, settings: {} };
      const preview = await previewProjectExtension(project.id, fix.keep.slug, body);
      if (preview.problems.length > 0 || preview.choices.length > 0) {
        setFailure(t("fix.keepNeedsChoice", { name: nameOf(fix.keep.id) }));
        return;
      }
      await addProjectExtension(project.id, fix.keep.slug, body);
      setSaid(t("fix.keptDone", { name: nameOf(fix.keep.id), source }));
      onChanged();
    } catch (error) {
      logFailure(`Keeping ${fix.keep.slug} did not work`, error);
      setFailure(t("fix.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function removeAlso(fix: Fix, merged = false) {
    setBusy(true);
    setFailure(undefined);
    try {
      await removeProjectExtension(project.id, slugOf(fix.broken.key), {
        branch: source,
        deleteTables: false,
        withDependants: false,
      });
      setSaid(t("fix.removedDone", { name: nameOf(fix.broken.name), source }));
      setAsking(undefined);
      setConflicts(false);
      onChanged();
    } catch (error) {
      logFailure("Removing the module did not work", error);
      setFailure(t(merged ? "fix.failedAfterMerge" : "fix.failed", { target, source }));
    } finally {
      setBusy(false);
    }
  }

  async function bringThenRemove(fix: Fix) {
    if (heads.target === null) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await mergeBranches(
        project.id,
        { expected: { source: heads.target, target: heads.source } },
        { source: target, target: source },
      );
    } catch (error) {
      setBusy(false);
      if (answeredProblem(error) === "merge_conflict") setConflicts(true);
      else setFailure(t("fix.failed"));
      return;
    }
    setBusy(false);
    // The merge commit is written: the checks are read again whatever the removal says.
    onChanged();
    await removeAlso(fix, true);
  }

  const status =
    said !== undefined ? (
      <p role="status" className="rounded-lg border p-2.5 text-sm">
        {said}
      </p>
    ) : undefined;
  if (said !== undefined) return { items: [], status };

  const choice = (title: string, note: string, action: ReactNode, more?: ReactNode) => (
    <div className="flex flex-col gap-1.5 border-t py-2 pr-1 pl-8">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm">{title}</span>
          <span className="text-xs text-muted-foreground">{note}</span>
        </div>
        {action}
      </div>
      {more}
    </div>
  );

  const items = fixes.map((fix): FoldItem => {
    const key = `${fix.broken.key}-${fix.lacks}`;
    const open = unfolded === key;
    const asked = asking?.broken.key === fix.broken.key;
    return {
      key,
      name: t("fix.lacks", {
        name: nameOf(fix.broken.name),
        lacks: fix.keep === null ? fix.lacks : nameOf(fix.keep.id),
        source,
      }),
      end: () => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={open}
          onClick={() => setUnfolded(open ? undefined : key)}
        >
          {t("fix.settle")}
          {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
        </Button>
      ),
      below: open && (
        <>
          {fix.keep !== null &&
            choice(
              t("fix.keepTitle", { name: nameOf(fix.keep.id) }),
              t("fix.keepBody", { source }),
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={t("fix.keepAction", { name: nameOf(fix.keep.id) })}
                onClick={() => void keep(fix)}
              >
                {t("fix.keepShort")}
              </Button>,
            )}
          {choice(
            t("fix.removeTitle", { name: nameOf(fix.broken.name) }),
            t("fix.removeBody", { source, target }),
            asked ? null : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={t("fix.removeAction", { name: nameOf(fix.broken.name) })}
                onClick={() => setAsking(fix)}
              >
                {t("fix.removeShort")}
              </Button>
            ),
            asked && (
              <div className="flex flex-col gap-1.5">
                <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
                  <li>{t("fix.step1", { source, target })}</li>
                  <li>{t("fix.step2", { name: nameOf(fix.broken.name), source })}</li>
                </ol>
                <p className="text-sm text-muted-foreground">{t("fix.stopsOnConflict")}</p>
                {conflicts && (
                  <div className="flex flex-col gap-1.5">
                    <p role="alert" className="text-sm">
                      {t("fix.conflicts", { source, target })}
                    </p>
                    <ResolveBranchConflicts
                      project={project}
                      source={target}
                      target={source}
                      focusAfter={focusAfter}
                      onSettled={() => void removeAlso(fix)}
                    />
                  </div>
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setAsking(undefined);
                      setConflicts(false);
                    }}
                  >
                    {t("fix.cancel")}
                  </Button>
                  {!conflicts && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void bringThenRemove(fix)}
                    >
                      {t("fix.bringAndRemove", { target, source })}
                    </Button>
                  )}
                </div>
              </div>
            ),
          )}
          {failure !== undefined && (
            <div className="border-t py-2 pl-8">
              <FormError message={failure} />
            </div>
          )}
        </>
      ),
    };
  });
  return { items, status };
}
