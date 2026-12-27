import { Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AnsiText } from "#src/components/ansi-text";
import { FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { Summary } from "#src/components/ui/disclosure";
import { type DesktopLocal, type DesktopLocalStatus } from "#src/lib/desktop";

/** The state of the Local this application runs for a project, told as it changes. */
function useDesktopLocal(local: DesktopLocal, projectId: string) {
  const [status, setStatus] = useState<DesktopLocalStatus>();
  useEffect(() => {
    let current = true;
    void local.status(projectId).then((first) => current && setStatus(first));
    const stop = local.onStatus((id, next) => id === projectId && setStatus(next));
    return () => {
      current = false;
      stop();
    };
  }, [local, projectId]);
  return status;
}

/**
 * Local, started by the desktop application instead of a terminal (ADR 0054): one button, its
 * state, what it wrote when it fails. Once it runs, `onKey` is given the admin key of the project,
 * which the page keeps as if it had been pasted.
 */
export function DesktopLocalControl({
  local,
  projectId,
  onKey,
}: {
  local: DesktopLocal;
  projectId: string;
  onKey: (key: string) => void;
}) {
  const { t } = useTranslation("environments");
  const status = useDesktopLocal(local, projectId);
  const key = status?.state === "running" ? status.key : null;
  useEffect(() => {
    if (key) onKey(key);
  }, [key, onKey]);

  const state = status?.state ?? "stopped";
  const busy = state === "preparing" || state === "running";
  return (
    <div className="flex flex-col gap-2 border-b px-6 py-4 text-sm" data-state={state}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <span className="font-medium">{t("local.desktop.title")}</span>
          <span className="text-muted-foreground">{t("local.desktop.hint")}</span>
        </div>
        <span role="status" className="text-muted-foreground">
          {t(`local.desktop.states.${state}`)}
        </span>
        {busy ? (
          <Button variant="outline" onClick={() => void local.stop(projectId)}>
            <Square aria-hidden />
            {t("local.desktop.stop")}
          </Button>
        ) : (
          <>
            <Button onClick={() => void local.start(projectId)}>
              <Play aria-hidden />
              {t("local.desktop.start")}
            </Button>
            {status?.folder && (
              <Button variant="ghost" onClick={() => void local.start(projectId, true)}>
                {t("local.desktop.change")}
              </Button>
            )}
          </>
        )}
      </div>
      {status?.folder && (
        <p className="text-muted-foreground">
          {t("local.desktop.folder")} <code className="font-mono">{status.folder}</code>
        </p>
      )}
      {status?.problem && (
        <FormError size="inherit" message={t(`local.desktop.problems.${status.problem}`)} />
      )}
      {status && status.log.length > 0 && (
        <details className="group">
          <Summary className="cursor-pointer items-center text-muted-foreground">
            {t("local.desktop.output")}
          </Summary>
          <pre className="mt-2 max-h-60 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
            <AnsiText text={status.log.slice(-40).join("\n")} />
          </pre>
        </details>
      )}
    </div>
  );
}
