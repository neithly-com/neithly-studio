import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getReadSessionQueryKey, signOut, useReadSession } from "#src/api/generated/api";
import { RAIL_ITEM, ROW } from "#src/components/sidebar-place";
import { announce } from "#src/lib/ui/announce";
import { cn } from "#src/lib/utils";

/**
 * « Se déconnecter », at the bottom of the sidebar, under the name of the account; nothing while
 * the tool has no account. What the pages read is forgotten with the session: the next person at
 * this browser sees none of it.
 */
export function SignOutButton({ rail }: { rail: boolean }) {
  const { t } = useTranslation("shell");
  const queryClient = useQueryClient();
  const account = useReadSession().data?.account;
  const [sending, setSending] = useState(false);
  if (!account) return null;
  const label = t("account.signOut", { name: account.name });
  return (
    <button
      type="button"
      disabled={sending}
      title={rail ? label : undefined}
      onClick={async () => {
        setSending(true);
        try {
          await signOut();
          const key = getReadSessionQueryKey();
          queryClient.removeQueries({
            predicate: (query) => JSON.stringify(query.queryKey) !== JSON.stringify(key),
          });
          queryClient.setQueryData(key, { accounts: true, account: null });
        } catch {
          announce(t("account.signOutFailed"));
          setSending(false);
        }
      }}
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
  );
}
