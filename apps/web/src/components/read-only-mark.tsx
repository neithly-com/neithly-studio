import { useParams, useRouter } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Tooltip } from "#src/components/ui/tooltip";
import { useCanWrite } from "#src/lib/rights";

/**
 * « Read only », in the header of every page of a project, for a reader: it says once why the pages
 * have none of the buttons the guide speaks of. Nothing for anyone else, nor for a header drawn
 * alone, outside the app, which has no page.
 */
export function ReadOnlyMark() {
  return useRouter({ warn: false }) ? <OnProject /> : null;
}

function OnProject() {
  const { t } = useTranslation("shell");
  const canWrite = useCanWrite();
  const { project } = useParams({ strict: false });
  if (canWrite || project === undefined) return null;
  return (
    <Tooltip content={t("readOnlyHint")}>
      <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs text-muted-foreground max-md:w-7 max-md:justify-center max-md:px-0">
        <Eye aria-hidden className="size-3.5" />
        <span className="max-md:sr-only">{t("readOnly")}</span>
      </span>
    </Tooltip>
  );
}
