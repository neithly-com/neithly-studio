import { Link } from "@tanstack/react-router";
import { Workflow } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { EnvironmentPlan } from "#src/api/generated/api.schemas";
import { StateBlock } from "#src/components/load-state";
import { buttonVariants } from "#src/components/ui/button";
import { projectEditorLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/**
 * Whether every API of the environment described itself now and none has a workflow. One that did
 * not answer, or was read from what the tool kept, leaves it unknown.
 */
export function describesNoWorkflow(plan: EnvironmentPlan | undefined) {
  return (
    plan !== undefined &&
    plan.applications.length > 0 &&
    plan.applications.every((each) => each.source === "live" && each.plan?.workflows.length === 0)
  );
}

/** The tabs of the console that have nothing to show without a workflow. */
export type NoWorkflowTab = "workflows" | "runs" | "events" | "flow";

/**
 * What a console tab says, in the middle of its page, when the APIs of its environment describe no
 * workflow (ADR 0025): what the tab needs, and where the first one is made, which brings the engine.
 */
export function NoWorkflowState({
  tab,
  environment,
  project,
  deployedByTool,
}: {
  tab: NoWorkflowTab;
  /** Its name, as the page says it. */
  environment: string;
  /** The slug of the project. */
  project: string;
  deployedByTool: boolean;
}) {
  const { t } = useTranslation("common");
  const canWrite = useCanWrite();
  return (
    <StateBlock
      icon={Workflow}
      className="mx-auto my-12 max-w-lg"
      heading={
        <h2 className="text-lg font-semibold text-foreground">
          {t("noWorkflowState.heading", { name: environment })}
        </h2>
      }
      actions={
        canWrite ? (
          <Link {...projectEditorLink(project)} className={buttonVariants()}>
            {t("noWorkflowState.open")}
          </Link>
        ) : undefined
      }
    >
      <p>{t(`noWorkflowState.needs.${tab}`)}</p>
      <p>{t(deployedByTool ? "noWorkflowState.deployed" : "noWorkflowState.first")}</p>
    </StateBlock>
  );
}
