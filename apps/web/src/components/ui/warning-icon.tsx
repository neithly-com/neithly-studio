import { Link, type LinkProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { buttonVariants } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/**
 * What is wrong with the field at its left, as an icon: its tooltip says it, and a screen reader
 * reads it as its name. With `link`, pressing it goes where it is put right; else it shows the
 * tooltip, for a touch screen.
 */
export function WarningIcon({
  label,
  link,
  children,
}: {
  /** The whole of what it says, as text. */
  label: string;
  link?: LinkProps | undefined;
  /** The same, with what is code drawn as code. The label itself when there is none. */
  children?: ReactNode;
}) {
  const look = {
    "aria-label": label,
    className: cn(
      buttonVariants({ variant: "ghost", size: "icon" }),
      "text-status-waiting hover:bg-status-waiting/10 hover:text-status-waiting dark:hover:bg-status-waiting/10",
    ),
  };
  const icon = <TriangleAlert aria-hidden />;
  return (
    <Tooltip content={children ?? label} pressed={link === undefined}>
      {link ? (
        <Link {...link} {...look}>
          {icon}
        </Link>
      ) : (
        <button type="button" {...look}>
          {icon}
        </button>
      )}
    </Tooltip>
  );
}
