import { CircleX } from "lucide-react";
import { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useListJobs } from "#src/api/generated/api";
import { JobDialog } from "#src/components/checks-status";
import { Button } from "#src/components/ui/button";
import { WritersOnly } from "#src/components/writers-only";

/**
 * What the status bar of the editor says when the install of a branch failed, which the editor
 * started to give TypeScript its packages: the failure, the log of the install, and a new try. It
 * is not tried again by itself.
 */
export function InstallFailure({
  projectId,
  branch,
  onRetry,
}: {
  projectId: string;
  branch: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation(["editor", "checks"]);
  const jobs = useListJobs(projectId, { branch, kind: "install" });
  const job = jobs.data?.jobs[0];
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <span className="flex items-center gap-1.5 text-destructive">
        <CircleX aria-hidden className="size-3.5" /> {t("editor:languageServer.install-failed")}
      </span>
      {job !== undefined && (
        <Button
          ref={trigger}
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-xs"
          onClick={() => setOpen(true)}
        >
          {t("editor:bar.installLog")}
        </Button>
      )}
      {/* The API leaves out the install of a reader. */}
      <WritersOnly>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-xs" onClick={onRetry}>
          {t("editor:bar.installRetry")}
        </Button>
      </WritersOnly>
      {job !== undefined && (
        <JobDialog
          job={job}
          open={open}
          onOpenChange={setOpen}
          finalFocus={trigger}
          title={
            <Trans
              t={t}
              i18nKey="checks:install.ofCode"
              values={{ branch }}
              components={{ code: <code className="font-mono" /> }}
            />
          }
        />
      )}
    </>
  );
}
