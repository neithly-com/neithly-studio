import type { IndexedWorkflow } from "@repo/element-index";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

/**
 * Beside the end of an HTTP workflow that answers nothing: adds the Return that gives back the
 * result its last step keeps.
 */
export function GiveBack({
  workflow,
  disabled,
  onGiveBack,
}: {
  workflow: IndexedWorkflow;
  disabled: boolean;
  onGiveBack: ((name: string) => void) | undefined;
}) {
  const { t } = useTranslation("parts");
  const name = workflow.emptyAnswer?.give;
  if (name === undefined || !onGiveBack) return null;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onGiveBack(name)}
      className="inline-flex h-[26px] items-center gap-1.5 rounded-[10px] border border-dashed border-primary/60 px-3 text-xs whitespace-nowrap text-primary outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      <Plus aria-hidden className="size-3.5" /> {t("end.giveBack", { name })}
    </button>
  );
}
