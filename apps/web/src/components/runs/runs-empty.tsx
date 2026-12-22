import { Link } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { sentenceLink } from "#src/components/ui/text-link";
import type { workflowLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/**
 * A page of the project with no run: for these filters (with the way to remove them), past the
 * last older run, or none yet. Never said of runs kept behind the pill.
 */
export function RunsEmpty({
  filtered,
  older,
  onClear,
  calls,
}: {
  filtered: boolean;
  /** A page of older runs. */
  older: boolean;
  onClear: () => void;
  /** The calls of the workflow asked for, when it answers in the request and leaves no run. */
  calls?: { workflow: string; count: number; link: ReturnType<typeof workflowLink> } | undefined;
}) {
  const { t } = useTranslation("runs");
  return (
    <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
      {filtered ? (
        <>
          {t("empty.filtered")}{" "}
          {/* A word of the sentence, on its line, with a target of its own around it. */}
          <Button
            variant="link"
            onClick={onClear}
            className="hit-area h-auto p-0 align-baseline underline hover:decoration-2 pointer-coarse:h-auto"
          >
            {t("empty.clear")}
          </Button>
        </>
      ) : older ? (
        t("empty.older")
      ) : (
        t("empty.none")
      )}
      {calls && (
        <p className="mt-2">
          <Trans
            t={t}
            i18nKey="empty.calls"
            count={calls.count}
            values={{ workflow: calls.workflow }}
            components={{
              name: <span className="font-mono" />,
              calls: <Link {...calls.link} className={cn("hit-area", sentenceLink)} />,
            }}
          />
        </p>
      )}
    </div>
  );
}
