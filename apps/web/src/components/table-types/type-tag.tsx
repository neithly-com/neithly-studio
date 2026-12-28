import { UserRound, UsersRound } from "lucide-react";
import { useTranslation } from "react-i18next";

import { tagColorOf } from "#src/components/extensions/extension-look";
import { extensionIdOf, type NamedType, typeLabel } from "#src/components/table-types/table-types";
import { Tag } from "#src/components/ui/tag";
import { Tooltip } from "#src/components/ui/tooltip";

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
      <Tag
        palette={color || { tint: "bg-primary/15", text: "text-primary" }}
        icon={Icon}
        noTitle
        className="relative z-10 shrink-0"
      >
        {typeLabel(type)}
      </Tag>
    </Tooltip>
  );
}
