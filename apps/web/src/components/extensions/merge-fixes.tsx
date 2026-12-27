import { type RefObject, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  addProjectExtension,
  mergeBranches,
  previewProjectExtension,
  removeProjectExtension,
} from "#src/api/generated/api";
import type { ExtensionCheck, Project } from "#src/api/generated/api.schemas";
import { ResolveBranchConflicts } from "#src/components/branch-conflicts";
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
 * (mockup 7, ADR 0091), written as drafts of the source branch, never committed: "keep" puts the
 * removed extension back; "remove also" first brings the target into the source (the extension that
 * needs it was added there), then writes the removal, so the target is never broken in between.
 */
export function MergeFixes({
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
}) {
  const { t } = useTranslation("requests");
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

  if (said !== undefined) {
    return (
      <p role="status" className="rounded-lg border p-2.5 text-sm">
        {said}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {fixes.map((fix) => (
        <div key={`${fix.broken.key}-${fix.lacks}`} className="flex flex-col gap-2">
          <p className="text-sm">
            {t("fix.lacks", { name: nameOf(fix.broken.name), lacks: fix.lacks, source, target })}
          </p>
          {fix.keep !== null && (
            <div className="flex flex-col gap-1.5 rounded-lg border p-2.5">
              <p className="font-medium">{t("fix.keepTitle", { name: nameOf(fix.keep.id) })}</p>
              <p className="text-sm text-muted-foreground">{t("fix.keepBody", { source })}</p>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void keep(fix)}
                >
                  {t("fix.keepAction", { name: nameOf(fix.keep.id) })}
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1.5 rounded-lg border p-2.5">
            <p className="font-medium">{t("fix.removeTitle", { name: nameOf(fix.broken.name) })}</p>
            <p className="text-sm text-muted-foreground">
              {t("fix.removeBody", { source, target })}
            </p>
            {asking?.broken.key === fix.broken.key ? (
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
            ) : (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setAsking(fix)}
                >
                  {t("fix.removeAction", { name: nameOf(fix.broken.name) })}
                </Button>
              </div>
            )}
          </div>
        </div>
      ))}
      {failure !== undefined && <FormError message={failure} />}
    </div>
  );
}
