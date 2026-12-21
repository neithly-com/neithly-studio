import { Download } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Section, Setting } from "#src/components/settings-rows";
import { buttonVariants } from "#src/components/ui/button";
import { sentenceLink } from "#src/components/ui/text-link";
import {
  DESKTOP_APP_URL,
  inDesktop,
  installerUrl,
  type InstallerSystem,
  systemOf,
} from "#src/lib/desktop";
import { cn } from "#src/lib/utils";

const SYSTEMS: InstallerSystem[] = ["windows", "macos", "linux"];

/**
 * In the settings of a browser (ADR 0054): the installer of the desktop application, the one for
 * the system of this browser first. Nothing in the application itself, which is it.
 */
export function DesktopDownload() {
  const { t } = useTranslation("settings");
  if (inDesktop()) return null;
  const mine = systemOf(navigator.userAgent);
  return (
    <Section title={t("desktop.title")}>
      <Setting
        label={t("desktop.download")}
        hint={
          <>
            {t("desktop.hint")}{" "}
            <a href={DESKTOP_APP_URL} target="_blank" rel="noreferrer" className={sentenceLink}>
              {t("desktop.releases")}
            </a>
          </>
        }
      >
        <div className="flex flex-wrap gap-2">
          {(mine ? [mine, ...SYSTEMS.filter((system) => system !== mine)] : SYSTEMS).map(
            (system) => (
              <a
                key={system}
                href={installerUrl(system)}
                className={cn(buttonVariants({ variant: system === mine ? "default" : "outline" }))}
              >
                {system === mine && <Download aria-hidden />}
                {t(`desktop.systems.${system}`)}
              </a>
            ),
          )}
        </div>
      </Setting>
    </Section>
  );
}
