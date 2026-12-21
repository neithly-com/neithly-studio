import { Download } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useInstallers } from "#src/components/desktop-installers";
import { Section, Setting } from "#src/components/settings-rows";
import { buttonVariants } from "#src/components/ui/button";
import { sentenceLink } from "#src/components/ui/text-link";
import { inDesktop, type InstallerSystem, systemOf } from "#src/lib/desktop";
import { cn } from "#src/lib/utils";

const SYSTEMS: InstallerSystem[] = ["windows", "macos", "linux"];

/**
 * In the settings of a browser (ADR 0054): the installer of the desktop application, the one for
 * the system of this browser first. Nothing in the application itself, which is it.
 */
export function DesktopDownload() {
  const { t } = useTranslation("settings");
  const installers = useInstallers();
  if (inDesktop()) return null;
  const mine = systemOf(navigator.userAgent);
  const offered = (mine ? [mine, ...SYSTEMS.filter((system) => system !== mine)] : SYSTEMS).filter(
    (system) => installers.systems?.includes(system) ?? true,
  );
  return (
    <Section title={t("desktop.title")}>
      <Setting
        label={t("desktop.download")}
        hint={
          <>
            {t("desktop.hint")}{" "}
            <a
              href={installers.releasesUrl}
              target="_blank"
              rel="noreferrer"
              className={sentenceLink}
            >
              {t("desktop.releases")}
            </a>
          </>
        }
      >
        {offered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("desktop.none")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {offered.map((system) => (
              <a
                key={system}
                href={installers.urlOf(system)}
                className={cn(buttonVariants({ variant: system === mine ? "default" : "outline" }))}
              >
                {system === mine && <Download aria-hidden />}
                {t(`desktop.systems.${system}`)}
              </a>
            ))}
          </div>
        )}
      </Setting>
    </Section>
  );
}
