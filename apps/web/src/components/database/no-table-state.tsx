import { Link } from "@tanstack/react-router";
import { Database } from "lucide-react";
import { useTranslation } from "react-i18next";

import { StateBlock } from "#src/components/load-state";
import { buttonVariants } from "#src/components/ui/button";
import { projectEditorLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/**
 * What the Database page says when the code declares no table: as the pages of the workflows say
 * theirs (`NoWorkflowState`), with the editor, where the first table is written, one click away.
 */
export function NoTableState({ environment, project }: { environment: string; project: string }) {
  const { t } = useTranslation("database");
  const canWrite = useCanWrite();
  return (
    <StateBlock
      icon={Database}
      className="mx-auto my-12 max-w-lg"
      heading={
        <h2 className="text-lg font-semibold text-foreground">
          {t("noTableState.heading", { name: environment })}
        </h2>
      }
      actions={
        canWrite ? (
          <Link {...projectEditorLink(project)} className={buttonVariants()}>
            {t("noTableState.open")}
          </Link>
        ) : undefined
      }
    >
      <p>{t("noTable")}</p>
    </StateBlock>
  );
}
