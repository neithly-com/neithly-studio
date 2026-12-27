import { Popover } from "@base-ui/react/popover";
import type { ReactNode, RefObject } from "react";
import { Trans, useTranslation } from "react-i18next";

import type { Job } from "#src/api/generated/api.schemas";
import type { LineAction } from "#src/components/activity-line";
import { ActivityRow, useActivityMenu } from "#src/components/activity-menu";
import { failedStepName } from "#src/components/job-words";
import { badgeClassName, type Tone } from "#src/components/project-status";
import { Time } from "#src/components/time";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/**
 * A badge of the header for a job of the branch, beside the state of the project and with its
 * look (the owner's ask of 2026-12-09: the explorer keeps nothing under « Changements »): an icon
 * alone when all is well, an icon and a word otherwise, the whole sentence on hover and in its
 * name. What it says in full, and what acts on it, opens under it.
 */
export function JobBadge({
  tone,
  icon,
  word,
  message,
  label,
  open,
  onOpenChange,
  trigger,
  className,
  row,
  children,
}: {
  tone: Tone;
  icon: ReactNode;
  /** A word or two, shown unless all is well: the start of `message`, which names the badge. */
  word?: string | undefined;
  message: string;
  /** The name of what opens under it. */
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  className?: string;
  /** What it says as a row of the activity menu, where it goes when it asks nothing. */
  row: {
    title: string;
    detail?: ReactNode;
    running?: boolean;
    order: number;
    /** The button at its right: what puts the state right. */
    action?: LineAction | undefined;
  };
  children: ReactNode;
}) {
  const menu = useActivityMenu();
  // In the activity menu, whatever its state: what fails counts on the button (`tone`).
  if (menu !== null) {
    return (
      <ActivityRow
        title={row.title}
        detail={row.detail}
        running={row.running ?? false}
        label={label}
        order={row.order}
        action={row.action}
        tone={tone}
        open={open}
        onOpenChange={onOpenChange}
        trigger={trigger}
      >
        {children}
      </ActivityRow>
    );
  }
  return (
    <PopoverRoot open={open} onOpenChange={onOpenChange}>
      <Tooltip content={message}>
        <Popover.Trigger
          ref={trigger}
          aria-label={message}
          className={badgeClassName(tone, word !== undefined)}
        >
          {icon}
          {word !== undefined && <span>{word}</span>}
        </Popover.Trigger>
      </Tooltip>
      <PopoverPopup
        label={label}
        align="end"
        className={cn("flex max-w-[calc(100vw-2rem)] flex-col gap-2 p-3 text-xs", className)}
      >
        {children}
      </PopoverPopup>
    </PopoverRoot>
  );
}

/** The detail of a job that failed, as a row of the menu says it: the step it failed at, and when. */
export function FailedDetail({ job }: { job: Job }) {
  const { t } = useTranslation("checks");
  const step = failedStepName(job);
  return step === undefined ? (
    <Time value={job.endedAt} />
  ) : (
    <Trans
      t={t}
      i18nKey="failed.rowDetail"
      values={{ step }}
      components={{ when: <Time value={job.endedAt} /> }}
    />
  );
}
