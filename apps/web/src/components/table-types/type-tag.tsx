import { UserRound, UsersRound } from "lucide-react";
import { useTranslation } from "react-i18next";

import { tagColorOf } from "#src/components/extensions/extension-look";
import { extensionIdOf, type NamedType, typeLabel } from "#src/components/table-types/table-types";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/**
 * What a table is for, beside its name in a list: who brings the type is said on hover only, so
 * that a list of tables stays a list of names.
 */
export function TypeTag({ type }: { type: NamedType }) {
  const { t } = useTranslation("tableTypes");
  const { extension } = type;
  const color = extension && tagColorOf(extensionIdOf(extension.key));
  const Icon = extension ? UsersRound : UserRound;
  return (
    <Tooltip content={extension ? t("byExtension", { name: extension.name }) : t("byTool")}>
      <span
        className={cn(
          "relative z-10 inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-xs font-medium",
          color ? [color.tint, color.text] : "bg-primary/15 text-primary",
        )}
      >
        <Icon aria-hidden className="size-3 shrink-0" />
        {typeLabel(type)}
      </span>
    </Tooltip>
  );
}
