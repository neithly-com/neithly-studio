import type { CodeFlow, IndexedWorkflow, OutlineNode } from "@repo/element-index";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Organigram } from "#src/components/organigram/organigram";
import { Pile } from "#src/components/organigram/pile";
import { cn } from "#src/lib/utils";

/**
 * What a flow draws as: the trigger and the outline are the parts a chart reads of a workflow
 * (#510). Nothing here is written, so it takes the settings of none.
 */
function asWorkflow(path: string, flow: CodeFlow): IndexedWorkflow {
  return {
    kind: "workflow",
    path,
    at: flow.at,
    form: "decorator",
    declaredAs: flow.name,
    version: 1,
    trigger: flow.trigger,
    outline: flow.outline,
  } as IndexedWorkflow;
}

/**
 * The methods of a function (its steps) or of a controller (its routes), as the flowchart or the
 * stack of a workflow draws them, one at a time. Read only: a part opens its place in the code.
 */
export function FlowCharts({
  path,
  text,
  flows,
  view,
  onShowCode,
}: {
  path: string;
  text: string;
  flows: CodeFlow[];
  view: "organigram" | "pile";
  onShowCode: (line: number, character?: number) => void;
}) {
  const { t } = useTranslation("editor");
  const [chosen, setChosen] = useState(0);
  const flow = flows[Math.min(chosen, flows.length - 1)];
  const workflow = useMemo(() => (flow ? asWorkflow(path, flow) : undefined), [path, flow]);
  if (!flow || !workflow) return null;
  const onSelect = (node: OutlineNode) => onShowCode(node.at.line);
  return (
    <div className="flex h-full min-h-0 flex-col">
      {flows.length > 1 && (
        <div
          role="group"
          aria-label={t("flows.pick")}
          className="flex shrink-0 flex-wrap gap-1 border-b px-2 py-1.5"
        >
          {flows.map((each, place) => (
            <button
              key={each.name}
              type="button"
              aria-pressed={each === flow}
              onClick={() => setChosen(place)}
              className={cn(
                "rounded-md px-2 py-1 font-mono text-xs hover:bg-accent",
                each === flow && "bg-accent font-medium",
              )}
            >
              {each.name}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1">
        {view === "organigram" ? (
          <Organigram
            key={flow.name}
            workflow={workflow}
            text={text}
            selected={undefined}
            onSelect={onSelect}
          />
        ) : (
          <Pile
            key={flow.name}
            workflow={workflow}
            text={text}
            selected={undefined}
            onSelect={onSelect}
          />
        )}
      </div>
    </div>
  );
}
