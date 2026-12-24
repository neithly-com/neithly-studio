import { type Message, readMessage } from "@repo/extensions/messages";
import { useTranslation } from "react-i18next";

import { useExtensionName } from "#src/components/extensions/extension-names";

/**
 * The sentences of the server on an add or a removal, said by the console in its language (#1730).
 * One it does not know is shown as the server wrote it.
 */
export function useServerMessages(extension: string) {
  const { t, i18n } = useTranslation("extensions");
  const nameOf = useExtensionName();
  const list = (keys: string[]) =>
    new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(keys.map(nameOf));
  const sayKnown = (message: Message): string => {
    switch (message.code) {
      case "neededBy":
        return t("serverMessages.neededBy", {
          count: message.needers.length,
          needers: list(message.needers),
          needed: nameOf(message.needed),
        });
      case "brokenPlan":
        return t("serverMessages.brokenPlan", { name: message.extension });
      case "missingPackage":
        return t("serverMessages.missingPackage", { package: message.package, name: extension });
      case "noDatabase":
        return t("serverMessages.noDatabase", { name: extension });
    }
  };
  return {
    nameOf,
    say: (text: string) => {
      const message = readMessage(text);
      return message ? sayKnown(message) : text;
    },
  };
}

type Refusal = { info?: { message?: string; problems?: string[] } };

const brokenPlanOf = (error: unknown) => {
  const message = readMessage((error as Refusal).info?.message ?? "");
  return message?.code === "brokenPlan" ? message : undefined;
};

export const isBrokenExtension = (error: unknown) => brokenPlanOf(error) !== undefined;

/** An add refused because the extension itself is broken: said, with the technical reason folded. */
export function BrokenExtension({ error }: { error: unknown }) {
  const { t } = useTranslation("extensions");
  const message = brokenPlanOf(error);
  if (!message) return null;
  return (
    <div role="alert" className="flex flex-col gap-1 text-sm">
      <p className="text-destructive">
        {t("serverMessages.brokenPlan", { name: message.extension })}
      </p>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">{t("serverMessages.details")}</summary>
        <ul className="mt-1 font-mono wrap-anywhere">
          {(error as Refusal).info?.problems?.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
