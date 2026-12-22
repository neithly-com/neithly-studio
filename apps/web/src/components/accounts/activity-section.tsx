import { useTranslation } from "react-i18next";

import { useReadOwnSecurityLog } from "#src/api/generated/api";
import { SecurityLog } from "#src/components/accounts/security-log";
import { QueryState } from "#src/components/load-state";
import { Section } from "#src/components/settings-rows";

/** The sign-ins and sensitive changes of the account (ADR 0061), for its owner. */
export function ActivitySection() {
  const { t } = useTranslation("accounts");
  const query = useReadOwnSecurityLog();
  return (
    <Section title={t("activity.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{t("activity.hint")}</p>
      <QueryState query={query} loading={t("activity.loading")} error={t("activity.failed")}>
        {({ events }) => <SecurityLog events={events} />}
      </QueryState>
    </Section>
  );
}
