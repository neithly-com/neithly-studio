import { Link, type LinkProps } from "@tanstack/react-router";
import { type ReactNode, useId, useLayoutEffect } from "react";
import { createPortal } from "react-dom";

import {
  LINE_BODY,
  LineButton,
  type LineAction,
  LineDot,
  LineText,
  placeOf,
} from "#src/components/activity-line";
import { register, useActivityMenu } from "#src/components/activity-menu";
import type { Tone } from "#src/components/project-status";
import { cn } from "#src/lib/utils";

/**
 * A status that opens nothing under it, as a row of the menu: its state as a dot, its name and
 * its detail. The whole row leads to where it is set (`link`) or acts (`onPress`); or only
 * says it, and its button (`action`), at its right, is what puts it right.
 */
export function ActivityNote({
  title,
  detail,
  tone = "neutral",
  counts = tone === "danger" || tone === "warning",
  order,
  link,
  onPress,
  disabled = false,
  action,
}: {
  title: string;
  detail?: ReactNode;
  tone?: Tone;
  counts?: boolean;
  order: number;
  link?: LinkProps;
  onPress?: () => void;
  disabled?: boolean;
  action?: LineAction;
}) {
  const group = useActivityMenu();
  const id = useId();
  useLayoutEffect(
    () => register(id, { running: false, open: false, tone, counts, close: () => undefined }),
    [id, tone, counts],
  );
  const body = (
    <>
      <LineDot tone={tone} />
      <LineText title={title} detail={detail} />
    </>
  );
  const pressed = cn(LINE_BODY, "hover:bg-muted");
  return (
    group?.list &&
    createPortal(
      <div
        role="group"
        aria-label={title}
        style={{ order: placeOf(tone, order) }}
        className="flex items-start"
      >
        {link ? (
          <Link {...link} className={pressed} onClick={group.close}>
            {body}
          </Link>
        ) : onPress ? (
          <button
            type="button"
            disabled={disabled}
            className={cn(pressed, "disabled:opacity-60")}
            onClick={onPress}
          >
            {body}
          </button>
        ) : (
          <div className={LINE_BODY}>{body}</div>
        )}
        {action && <LineButton action={action} onLink={group.close} />}
      </div>,
      group.list,
    )
  );
}
