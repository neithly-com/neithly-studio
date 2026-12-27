import { Link, type LinkProps } from "@tanstack/react-router";
import { type ReactNode, useId, useLayoutEffect } from "react";
import { createPortal } from "react-dom";

import { register, useActivityMenu } from "#src/components/activity-menu";
import type { Tone } from "#src/components/project-status";
import { cn } from "#src/lib/utils";

/**
 * A status that opens nothing under it: a row that leads to where it is set (`link`), or acts
 * (`onPress`). Its name and its detail say it whole, as the row of a job does.
 */
export function ActivityNote({
  icon,
  title,
  detail,
  tone = "neutral",
  counts = tone === "danger" || tone === "warning",
  order,
  link,
  onPress,
  disabled = false,
}: {
  icon: ReactNode;
  title: string;
  detail?: ReactNode;
  tone?: Tone;
  counts?: boolean;
  order: number;
  link?: LinkProps;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const group = useActivityMenu();
  const id = useId();
  useLayoutEffect(
    () => register(id, { running: false, open: false, tone, counts, close: () => undefined }),
    [id, tone, counts],
  );
  const className =
    "flex items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted pointer-coarse:py-2.5 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0";
  const body = (
    <>
      {icon}
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{title}</span>
        {detail !== undefined && <span className="text-muted-foreground">{detail}</span>}
      </span>
    </>
  );
  return (
    group?.list &&
    createPortal(
      <div role="group" aria-label={title} style={{ order }} className="flex flex-col">
        {link ? (
          <Link {...link} className={className} onClick={group.close}>
            {body}
          </Link>
        ) : (
          <button
            type="button"
            disabled={disabled}
            className={cn(className, "disabled:opacity-60")}
            onClick={onPress}
          >
            {body}
          </button>
        )}
      </div>,
      group.list,
    )
  );
}
