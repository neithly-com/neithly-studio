import { CloudCheck, CloudOff, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RetryCountdown } from "#src/components/file-notices";
import { Spinner } from "#src/components/ui/busy";
import { Button } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { Segmented } from "#src/components/ui/segmented";
import type { DraftSaveState } from "#src/lib/editor/draft-queue";
import { cn } from "#src/lib/utils";

/**
 * One switch between the views of a file, in the row of its header. Its icons only in a wide pane:
 * in a narrow one, the names beside them get the room.
 */
export function ViewSwitch<Value extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string; icon: LucideIcon }[];
  onChange: (value: Value) => void;
  className?: string | undefined;
}) {
  return (
    <Segmented
      className={className}
      label={label}
      size="sm"
      value={value}
      options={options.map(({ icon: Icon, ...option }) => ({
        ...option,
        icon: <Icon aria-hidden className="@max-5xl:hidden" />,
      }))}
      onChange={onChange}
    />
  );
}

/** What is said of the saves of the file: saving, kept here, saved, or a draft; and the retry. */
export function SaveStatus({
  state,
  retryAt,
  hasDraft,
  onRetry,
}: {
  state: DraftSaveState["state"];
  /** When a save the tool did not answer is tried again, if it is to be. */
  retryAt?: number | undefined;
  hasDraft: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  return (
    <>
      {/* The live region says the state once; the countdown beside it is not read out each
        second (F-editeur-etats). */}
      <CutText
        as="p"
        role="status"
        className={cn(
          // Empty, it is a live region and nothing else: `-mr-2` takes back its gap of the row, so
          // that the names and the tabs beside it do not have a hole between them.
          "flex shrink-0 items-center gap-1 text-xs whitespace-nowrap empty:-mr-2",
          retryAt === undefined ? "text-muted-foreground" : "text-status-waiting",
        )}
        title={
          retryAt !== undefined
            ? t("save.keptHere")
            : hasDraft || state === "saving"
              ? t("save.automatic")
              : undefined
        }
      >
        {state === "saving" ? (
          <>
            <Spinner className="size-3.5" /> {t("common:saving")}
          </>
        ) : retryAt !== undefined ? (
          <>
            <CloudOff aria-hidden className="size-3.5" /> {t("save.unsaved")}
          </>
        ) : hasDraft ? (
          state === "saved" ? (
            <>
              <CloudCheck aria-hidden className="size-3.5" /> {t("save.saved")}
            </>
          ) : (
            t("save.draft")
          )
        ) : (
          ""
        )}
      </CutText>
      {retryAt !== undefined && state !== "saving" && (
        <>
          <RetryCountdown key={retryAt} at={retryAt} />
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            title={t("save.now")}
            onClick={() => onRetry()}
          >
            {t("common:actions.retry")}
          </Button>
        </>
      )}
    </>
  );
}
