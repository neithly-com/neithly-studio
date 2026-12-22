import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useReadSession } from "#src/api/generated/api";
import { useSignOut } from "#src/components/accounts/use-sign-out";
import { RAIL_ITEM, ROW } from "#src/components/sidebar-place";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/**
 * « Se déconnecter », at the bottom of the sidebar, under the name of the account; nothing while
 * the tool has no account.
 */
export function SignOutButton({ rail }: { rail: boolean }) {
  const { t } = useTranslation("shell");
  const account = useReadSession().data?.account;
  const { signOut, sending } = useSignOut();
  if (!account) return null;
  const label = t("account.signOut", { name: account.name });
  return (
    <Tooltip content={rail ? label : undefined}>
      <button
        type="button"
        disabled={sending}
        onClick={() => void signOut()}
        className={cn(ROW, rail ? RAIL_ITEM : "px-2 py-1.5")}
      >
        <LogOut aria-hidden />
        {rail ? (
          <span className="sr-only">{label}</span>
        ) : (
          <span className="flex min-w-0 flex-col items-start text-left">
            <span>{t("account.signOutShort")}</span>
            <span className="truncate text-xs text-muted-foreground">{account.name}</span>
          </span>
        )}
      </button>
    </Tooltip>
  );
}
