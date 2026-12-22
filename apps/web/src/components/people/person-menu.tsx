import { Menu } from "@base-ui/react/menu";
import { Crown, Ellipsis, KeyRound, Trash2, UserCheck, UserX } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Person } from "#src/api/generated/api.schemas";
import { IconButton } from "#src/components/ui/icon-button";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

export type PersonAction = "reset" | "handOver" | "disable" | "enable" | "remove";

/**
 * What an admin does to someone else, behind the « … » of their row. Only what the API accepts is
 * there: a disabled account is not handed the admin role.
 */
export function PersonMenu({
  person,
  onAction,
}: {
  person: Person;
  onAction: (action: PersonAction) => void;
}) {
  const { t } = useTranslation("accounts");
  const item = cn(menuItem, "[&_svg]:size-4 [&_svg]:text-muted-foreground");
  return (
    <MenuRoot>
      <Menu.Trigger
        data-row-menu=""
        render={<IconButton size="icon-sm" label={t("manage.actions", { name: person.name })} />}
      >
        <Ellipsis aria-hidden />
      </Menu.Trigger>
      <MenuPopup align="end" sideOffset={4} className="min-w-56">
        <Menu.Item className={item} onClick={() => onAction("reset")}>
          <KeyRound aria-hidden /> {t("manage.reset.label")}
        </Menu.Item>
        {!person.disabled && (
          <Menu.Item className={item} onClick={() => onAction("handOver")}>
            <Crown aria-hidden /> {t("manage.handOver.label")}
          </Menu.Item>
        )}
        {person.disabled ? (
          <Menu.Item className={item} onClick={() => onAction("enable")}>
            <UserCheck aria-hidden /> {t("manage.enable.label")}
          </Menu.Item>
        ) : (
          <Menu.Item className={item} onClick={() => onAction("disable")}>
            <UserX aria-hidden /> {t("manage.disable.label")}
          </Menu.Item>
        )}
        <Menu.Separator className="my-1 h-px bg-border" />
        <Menu.Item
          className={cn(
            menuItem,
            "text-destructive data-highlighted:text-destructive [&_svg]:size-4",
          )}
          onClick={() => onAction("remove")}
        >
          <Trash2 aria-hidden /> {t("remove.label")}
        </Menu.Item>
      </MenuPopup>
    </MenuRoot>
  );
}
