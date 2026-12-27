import { Bell, FileText, type LucideIcon, Mail, Plug, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";

type Named = Pick<ExtensionPreview["services"][number], "service" | "brought">;

/** The services of the tool, which the console says in its own words. */
const ICONS = { email: Mail, files: FileText, notify: Bell, ai: Sparkles };
const isOfTool = (service: string): service is keyof typeof ICONS => service in ICONS;

type NoValue = `services.noValue.${keyof typeof ICONS | "brought"}`;

type Words = {
  Icon: LucideIcon;
  name: string;
  /** What it does, for the project, then for the extension that asks for it. */
  does: string;
  allows: string;
  refused: string;
  /** The sentence for a variable with no value, and what it is given beside the names. */
  noValue: readonly [NoValue, { service?: string }];
  /** What the version of the branch did without it. */
  before: (version: string) => string;
};

/**
 * How the console says a service: its own words for those of the tool (ADR 0104), the text of its
 * author in the same sentences for one an extension brings (ADR 0110).
 */
export function useServiceWords() {
  const { t } = useTranslation("extensions");
  return ({ service, brought }: Named): Words => {
    if (isOfTool(service)) {
      return {
        Icon: ICONS[service],
        name: t(`services.name.${service}`),
        does: t(`services.does.${service}`),
        allows: t(`services.allows.${service}`),
        refused: t(`services.refused.${service}`),
        noValue: [`services.noValue.${service}`, {}],
        before: (version) => t(`services.before.${service}`, { version }),
      };
    }
    // Absent from an API older than this console, as the desktop's may be.
    const name = brought?.label ?? service;
    const extension = brought?.name ?? service;
    return {
      Icon: Plug,
      name,
      does: t("services.brought.does", { extension }),
      allows: t("services.brought.allows", { extension }),
      refused: t("services.brought.refused", { service: name }),
      noValue: ["services.noValue.brought", { service: name }],
      before: (version) => t("services.brought.before", { service: name, version }),
    };
  };
}
