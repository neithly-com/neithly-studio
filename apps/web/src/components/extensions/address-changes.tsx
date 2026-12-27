import { ArrowLeftRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import type { FoldGroup } from "#src/components/fold-list";

/**
 * The extensions of the project whose routes answer at another address once a change has rewritten
 * the runtime (the prefix of the project is then applied to all of them), as a group of the list
 * read before it: each with its address before and after, so the applications that call them are
 * changed too. With no line, and so not shown, when none moves.
 */
export function useAddressChanges(cause: "update" | "remove" | "routes" | "settings") {
  const { t } = useTranslation("extensions");
  return ({
    addressChanges,
    globalPrefix,
  }: Pick<ExtensionPreview, "addressChanges" | "globalPrefix">): FoldGroup => ({
    id: "addresses",
    label: t(cause === "routes" ? "add.addressChanges.others" : "add.addressChanges.title"),
    icon: ArrowLeftRight,
    color: "blue",
    foot: t(`add.addressChanges.why_${cause}`, { prefix: globalPrefix ?? "" }),
    items: addressChanges.map(({ extension, routes, before, after }) => ({
      key: extension,
      name: extension,
      note: t("add.addressChanges.routes", { count: routes }),
      // Among all that an update brings, its heading says there is something to look at.
      ...(cause === "update" || cause === "settings" ? { alert: true } : {}),
      end: () => (
        <span className="flex shrink-0 items-center gap-2 font-mono text-xs">
          <span className="text-muted-foreground">
            <span className="sr-only">{t("add.addressChanges.before")} </span>
            {before}
          </span>
          <span aria-hidden className="text-muted-foreground">
            →
          </span>
          <span>
            <span className="sr-only">{t("add.addressChanges.after")} </span>
            {after}
          </span>
        </span>
      ),
    })),
  });
}
