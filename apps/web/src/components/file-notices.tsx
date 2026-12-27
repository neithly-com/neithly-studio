import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "#src/lib/utils";

/** A notice above the tabs: one that warns, or one that informs. */
export function Notice({ info = false, children }: { info?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "border-b px-4 py-1.5 text-sm",
        info ? "bg-muted/50" : "border-status-waiting/40 bg-status-waiting/10",
      )}
    >
      {children}
    </div>
  );
}

/** Whole seconds until `at`, one at least: under a second left, it says 1 s until the try. */
const secondsUntil = (at: number) => Math.max(1, Math.ceil((at - Date.now()) / 1000));

/** The seconds before a save the tool did not answer is tried again, counted down. */
export function RetryCountdown({ at }: { at: number }) {
  const { t } = useTranslation("editor");
  // Keyed by `at` where it is drawn: a new try starts a countdown afresh.
  const [seconds, setSeconds] = useState(() => secondsUntil(at));
  useEffect(() => {
    const timer = setInterval(() => setSeconds(secondsUntil(at)), 250);
    return () => clearInterval(timer);
  }, [at]);
  return (
    <span className="shrink-0 text-xs whitespace-nowrap text-status-waiting">
      · {t("save.retryIn", { seconds })}
    </span>
  );
}
