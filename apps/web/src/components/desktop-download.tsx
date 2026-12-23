import { Download } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { useInstallers } from "#src/components/desktop-installers";
import { Section, Setting } from "#src/components/settings-rows";
import { buttonVariants } from "#src/components/ui/button";
import { sentenceLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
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

const DOWNLOADED_KEY = "neithly-studio.desktop-downloaded";
/** Long enough for the browser to start the download the click asked for. */
const DOWNLOAD_START_MS = 1000;
const downloadListeners = new Set<() => void>();

/**
 * Whether this browser took the installer. A page cannot tell that an application is installed
 * (R10: no browser says so), so the click is what is kept; the settings still hold the installers.
 */
function downloaded() {
  try {
    return window.localStorage.getItem(DOWNLOADED_KEY) === "1";
  } catch {
    // Storage closed: the button stays, as it would for a first visit.
    return false;
  }
}

function keepDownloaded() {
  try {
    window.localStorage.setItem(DOWNLOADED_KEY, "1");
  } catch {
    // Nothing to keep it in: the button comes back on the next page, which is harmless.
  }
  // Told a moment later: the button is unmounted at once otherwise, and the browser, which follows
  // the link after the click handlers, would find it gone and start no download.
  setTimeout(() => {
    for (const listener of downloadListeners) listener();
  }, DOWNLOAD_START_MS);
}

/**
 * In the header of every page, at its far right (R10): a discreet button for the installer of the
 * desktop application, the one for the system of this browser. Never in the application itself,
 * nor below 1 280 px (a tablet has no room: its crumbs would be squeezed), nor on a phone or a system with no installer, and gone once it was pressed.
 */
export function DesktopDownloadButton() {
  const { t } = useTranslation("shell");
  const done = useSyncExternalStore((listener) => {
    downloadListeners.add(listener);
    return () => downloadListeners.delete(listener);
  }, downloaded);
  const installers = useInstallers();
  const system = systemOf(navigator.userAgent);
  // Nothing published for this system (a 404 of GitHub): no button rather than a link that fails.
  if (
    done ||
    inDesktop() ||
    system === undefined ||
    installers.systems?.includes(system) === false
  ) {
    return null;
  }
  return (
    <Tooltip content={t("desktop.download")}>
      <a
        href={installers.urlOf(system)}
        aria-label={t("desktop.download")}
        onClick={keepDownloaded}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "hit-area shrink-0 text-muted-foreground hover:text-foreground max-xl:hidden pointer-coarse:h-8",
        )}
      >
        <Download aria-hidden />
        <span>{t("desktop.short")}</span>
      </a>
    </Tooltip>
  );
}
