import type { Message } from "@repo/extensions/messages";
import { useTranslation } from "react-i18next";

import { useExtensionName } from "#src/components/extensions/extension-names";

/** A sentence of the server with its code, as the API gives them beside its problems (`said`). */
type Said = { text: string; message: Message }[];

/** Why an add or a removal was refused, as the body of the error gives it. */
type Refusal = { info?: { problems?: string[]; said?: Said } };

/**
 * The sentences of the server on an add or a removal, said by the console in its language (#1730).
 * One with no code is shown as the server wrote it.
 */
export function useServerMessages() {
  const { t, i18n } = useTranslation("extensions");
  const nameOf = useExtensionName();
  const list = (keys: string[]) =>
    new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(keys.map(nameOf));
  const sayKnown = (message: Message, extension?: string): string => {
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
        return t("serverMessages.missingPackage", {
          package: message.package,
          name: message.extension,
        });
      case "noDatabase":
        return t("serverMessages.noDatabase", { name: extension ?? "" });
    }
  };
  /** A sentence of `problems` or `warnings`, `said` being the codes that came with them. */
  const say = (said: Said | undefined, text: string, extension?: string) => {
    const known = said?.find((each) => each.text === text);
    return known ? sayKnown(known.message, extension) : text;
  };
  return {
    nameOf,
    say,
    /** The reasons of a refusal, when the server gave codes for them. */
    refusal: (error: unknown, extension: string) => {
      const { problems, said } = (error as Refusal).info ?? {};
      // A broken plan is said by its own sentence, not by its technical reasons.
      const broken = brokenPlanOf(error);
      if (broken) return sayKnown(broken);
      return said?.length
        ? problems?.map((problem) => say(said, problem, extension)).join(" ")
        : undefined;
    },
  };
}

const brokenPlanOf = (error: unknown) =>
  (error as Refusal).info?.said?.find((each) => each.message.code === "brokenPlan")?.message as
    | Extract<Message, { code: "brokenPlan" }>
    | undefined;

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
