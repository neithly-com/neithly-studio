import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getReadSessionQueryKey, signOut } from "#src/api/generated/api";
import { logFailure } from "#src/lib/log-failure";
import { announce } from "#src/lib/ui/announce";

/**
 * Signs out. What the pages read is forgotten with the session: the next person at this browser
 * sees none of it. Shared by the sidebar and the Account page.
 */
export function useSignOut() {
  const { t } = useTranslation("shell");
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(false);
  const run = async () => {
    setSending(true);
    try {
      await signOut();
      const key = getReadSessionQueryKey();
      queryClient.removeQueries({
        predicate: (query) => JSON.stringify(query.queryKey) !== JSON.stringify(key),
      });
      queryClient.setQueryData(key, { accounts: true, account: null });
    } catch (error) {
      logFailure("Signing out did not work", error);
      announce(t("account.signOutFailed"));
      setSending(false);
    }
  };
  return { signOut: run, sending };
}
