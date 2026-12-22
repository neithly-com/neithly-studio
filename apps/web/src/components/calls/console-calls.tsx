import { Circle, CircleCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ToggleChip } from "#src/components/ui/toggle-chip";
import { setPreferences, usePreference } from "#src/lib/preferences";
import { cn } from "#src/lib/utils";

/**
 * « Afficher les appels de la console »: one choice for the routes and the log of every API, kept
 * in this browser.
 */
export function ConsoleCallsToggle({ className }: { className?: string }) {
  const { t } = useTranslation("monitoring");
  const shown = usePreference((preferences) => preferences.consoleCalls);
  const Icon = shown ? CircleCheck : Circle;
  return (
    <ToggleChip
      pressed={shown}
      onPressedChange={(next) => setPreferences({ consoleCalls: next })}
      className={cn("font-normal", className)}
    >
      <Icon aria-hidden className="size-3.5" />
      {t("consoleCalls")}
    </ToggleChip>
  );
}
