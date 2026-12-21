import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { CopyButton } from "#src/components/copy-button";
import { IconButton } from "#src/components/ui/icon-button";

/**
 * A secret the tool shows only once (an API key, the link of an invitation): what it is, its text
 * to copy, and a cross to close the box once it is copied. The tool keeps no copy, so closing it
 * is final: the sentence says so.
 */
export function SecretOnce({
  title,
  value,
  valueLabel,
  copyLabel,
  onClose,
}: {
  /** What it is and that it is shown now only: « La clé test n'est montrée que maintenant… ». */
  title: string;
  value: string;
  /** What names the text, for a screen reader. */
  valueLabel: string;
  copyLabel: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("common");
  return (
    <div role="status" className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 grow text-sm font-medium">{title}</p>
        <IconButton label={t("actions.close")} onClick={onClose} className="-m-1 shrink-0">
          <X aria-hidden />
        </IconButton>
      </div>
      <div className="flex items-center gap-2">
        <code
          aria-label={valueLabel}
          className="min-w-0 grow rounded-md bg-background px-2 py-1.5 font-mono text-xs break-all"
        >
          {value}
        </code>
        <CopyButton value={value} label={copyLabel} className="shrink-0" />
      </div>
    </div>
  );
}
