import { CircleHelp } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";

/**
 * The « ? » beside the access of a route: where its key is in each environment, which the tool never
 * shows (ADR 0041).
 */
export function RouteKeyHelp() {
  const { t } = useTranslation("creating");
  const id = useId();
  return (
    <>
      <Tooltip content={<span className="block max-w-80">{t("workflow.keyHelp")}</span>}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={t("workflow.keyHelpName")}
          aria-describedby={id}
        >
          <CircleHelp aria-hidden />
        </Button>
      </Tooltip>
      {/* A tooltip names and describes nothing: a screen reader gets the sentence here. */}
      <span id={id} hidden>
        {t("workflow.keyHelp")}
      </span>
    </>
  );
}
