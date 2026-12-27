import type { ComponentType, SVGProps } from "react";

import { OutageIcon } from "#src/components/environment-outage";
import type { ApplicationLook } from "#src/components/sidebar-place";
import type { TagTone } from "#src/components/ui/tag";
import type { OutageKind } from "#src/lib/environment";

/** The icon of each outage as a `Tag` icon, a stable component per kind: it keeps the turning of a deploy. */
export const OUTAGE_TAG_ICONS: Record<OutageKind, ComponentType<SVGProps<SVGSVGElement>>> = {
  deploying: ({ className }) => <OutageIcon kind="deploying" className={className} />,
  offline: ({ className }) => <OutageIcon kind="offline" className={className} />,
  unreadable: ({ className }) => <OutageIcon kind="unreadable" className={className} />,
  none: ({ className }) => <OutageIcon kind="none" className={className} />,
};

const TONES_OF_LOOK: Record<string, TagTone> = {
  "text-status-completed": "success",
  "text-status-waiting": "warning",
  "text-status-failed": "danger",
  "text-status-running": "info",
};

/** The `Tag` tone of the colour a look gives its icon. */
export const toneOf = (look: ApplicationLook): TagTone => TONES_OF_LOOK[look.tone] ?? "neutral";
