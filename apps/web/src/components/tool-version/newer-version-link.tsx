import { CircleArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";

import { PlaceLink } from "#src/components/sidebar-place";
import { useToolVersion } from "#src/components/tool-version/use-tool-version";
import { settingsLink } from "#src/lib/links";

/**
 * In the sidebar, while a newer version of the tool is out: the way to its section of the
 * settings. Nothing otherwise, offline included, and nothing while the version is read.
 */
export function NewerVersionLink({ rail }: { rail: boolean }) {
  const { t } = useTranslation("shell");
  const { data } = useToolVersion();
  if (data?.check !== "available" || !data.latest) return null;
  return (
    <PlaceLink
      link={{ ...settingsLink(), hash: "version" }}
      exact
      icon={<CircleArrowUp aria-hidden className="text-selected-border" />}
      label={t("nav.newVersion")}
      name={t("nav.newVersionNamed", { version: data.latest.version })}
      rail={rail}
    />
  );
}
