import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { Checkbox } from "#src/components/ui/checkbox";
import { InlineCode } from "#src/components/ui/inline-code";

type Dropped = ExtensionPreview["droppedRoutes"][number];

const ACCESS = {
  public: "routes.accessPublic",
  key: "routes.accessKey",
  user: "routes.accessUser",
} as const;

// With the routes it lists: a list that changes is read again.
const idOf = ({ extension, route, turnedOff = [] }: Dropped) =>
  [extension, route, ...turnedOff].join(" ");

// Absent from an API older than this console, as the desktop's may be.
const droppedBy = (preview: ExtensionPreview | undefined): readonly Dropped[] =>
  preview?.droppedRoutes ?? [];

/**
 * The routes that go with what the project set on them, which the person accepts one by one before
 * anything is written. Kept apart from the plan: accepting changes nothing in what it writes.
 */
export function useDroppedRoutes(preview: ExtensionPreview | undefined) {
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const dropped = droppedBy(preview);
  const sent: Record<string, string[]> = {};
  for (const each of dropped) {
    if (!accepted.has(idOf(each))) continue;
    // Once each: two of them may list the same routes.
    const routes = [...(sent[each.extension] ?? []), each.route, ...(each.turnedOff ?? [])];
    sent[each.extension] = [...new Set(routes)];
  }
  return {
    accepted,
    onAccept: (id: string, checked: boolean) =>
      setAccepted((before) => {
        const next = new Set(before);
        if (checked) next.add(id);
        else next.delete(id);
        return next;
      }),
    ready: dropped.every((each) => accepted.has(idOf(each))),
    sent: Object.keys(sent).length > 0 ? { dropRoutes: sent } : {},
    reset: () => setAccepted(new Set()),
  };
}

/** The warning and its confirmation, as those of an incompatibility: one block for each route. */
export function DroppedRoutes({
  preview,
  accepted,
  onAccept,
}: {
  preview: ExtensionPreview;
} & Pick<ReturnType<typeof useDroppedRoutes>, "accepted" | "onAccept">) {
  const { t } = useTranslation("extensions");
  const who = ({ access }: Dropped) =>
    typeof access === "object"
      ? t("updates.role", { role: access.role })
      : access && t(ACCESS[access]);
  return droppedBy(preview).map((each) => (
    <div
      key={idOf(each)}
      role="alert"
      className="flex flex-col gap-1.5 rounded-lg border border-destructive/40 p-2.5 text-sm"
    >
      <p className="text-destructive">
        {t(each.turnedOff ? "updates.turnedOff" : "updates.dropped", { name: each.name })}
      </p>
      <InlineCode className="self-start">{each.route}</InlineCode>
      <ul className="flex flex-col gap-0.5">
        {each.turnedOff && (
          <li>{t("updates.turnedOffNow", { routes: each.turnedOff.join(", ") })}</li>
        )}
        {each.access !== undefined && <li>{t("updates.droppedAccess", { who: who(each) })}</li>}
        {each.rateLimit !== undefined && (
          <li>
            {each.rateLimit === null
              ? t("updates.droppedNoLimit")
              : t("updates.droppedLimit", each.rateLimit)}
          </li>
        )}
      </ul>
      <p className="text-xs text-muted-foreground">
        {t(each.turnedOff ? "updates.turnedOffNext" : "updates.droppedNext")}
      </p>
      <label className="flex items-center gap-2">
        <Checkbox
          checked={accepted.has(idOf(each))}
          onChange={(event) => onAccept(idOf(each), event.target.checked)}
        />
        {t("updates.droppedRead")}
      </label>
    </div>
  ));
}
