import { Ban, Check } from "lucide-react";
import { useTranslation } from "react-i18next";

import { extensionName, TAG_SHAPE, tagLook } from "#src/components/extensions/extension-tag";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/**
 * An extension that asks for a service, as its tag, pressed to allow or refuse it: in its colour
 * with a check, or struck through with no colour.
 */
export function AllowedTag({
  id,
  service,
  allowed,
  readOnly,
  disabled,
  onAllow,
}: {
  id: string;
  /** The name of the service. */
  service: string;
  allowed: boolean;
  /** For who may not change it: it says how things are, not what a click does. */
  readOnly: boolean;
  disabled: boolean;
  onAllow: (allowed: boolean) => void;
}) {
  const { t } = useTranslation("extensions");
  const name = extensionName(id);
  const Icon = allowed ? Check : Ban;
  const said = readOnly
    ? t(allowed ? "services.page.isAllowed" : "services.page.isRefused", { name })
    : t(allowed ? "services.page.allowed" : "services.page.refused", { name });
  return (
    <Tooltip content={said}>
      <button
        type="button"
        aria-label={t("services.allow", { name, service })}
        aria-pressed={allowed}
        // Not `disabled`, which would drop the focus while the choice is written.
        aria-disabled={disabled || readOnly}
        onClick={() => {
          if (!disabled && !readOnly) onAllow(!allowed);
        }}
        className={cn(
          allowed
            ? cn(tagLook(id), "border-transparent")
            : cn(TAG_SHAPE, "border-dashed border-input text-muted-foreground line-through"),
          "h-6 border outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-60 pointer-coarse:h-11",
        )}
      >
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{name}</span>
      </button>
    </Tooltip>
  );
}
