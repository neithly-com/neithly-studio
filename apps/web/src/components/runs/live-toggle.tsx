import { Pause, Radio } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { type Preferences, setPreferences, usePreference } from "#src/lib/preferences";

type Pace = Exclude<Preferences["live"], 0>;

/**
 * The pace the live mode had when the viewer stopped it: started again, it takes it back. For the
 * time the tab is open; the preferences keep only the current pace.
 */
let resume: Pace = 5;

/**
 * Starts or stops the live mode of the list, at its pace. In the header from a tablet, beside the
 * heading on a phone. `reading`: whether this page is read live now (only the first page is).
 */
export function LiveToggle({
  reading,
  size = "sm",
}: {
  reading: boolean;
  /** `default` in the toolbar of a list, whose controls are 30 px. */
  size?: "default" | "sm";
}) {
  const { t } = useTranslation("common");
  const pace = usePreference((preferences) => preferences.live);
  return (
    <Button
      variant="ghost"
      size={size}
      aria-pressed={pace > 0}
      title={pace > 0 ? t("live.stop", { seconds: pace }) : t("live.start", { seconds: resume })}
      onClick={() => {
        if (pace > 0) {
          resume = pace as Pace;
        }
        setPreferences({ live: pace > 0 ? 0 : resume });
      }}
      className={reading ? "text-status-completed" : undefined}
    >
      {pace > 0 ? <Radio aria-hidden /> : <Pause aria-hidden />}
      {pace > 0 ? t("live.on", { seconds: pace }) : t("live.off")}
    </Button>
  );
}
