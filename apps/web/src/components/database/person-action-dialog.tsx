import { sayIn } from "@repo/schemas";
import { History, KeyRound, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useActOnPerson } from "#src/api/generated/api";
import type {
  PersonActionDone,
  PersonExtensions as Read,
  Project,
} from "#src/api/generated/api.schemas";
import { extensionName } from "#src/components/extensions/extension-tag";
import { errorMessage } from "#src/components/form";
import { extensionIdOf } from "#src/components/table-types/table-types";
import { TypedConfirmation } from "#src/components/typed-confirmation";
import { statusOf } from "#src/lib/api-error";
import type { EnvironmentPlace } from "#src/lib/links";
import { PROBLEM, problemOf } from "#src/lib/runs/runs";

type OfExtension = Read["extensions"][number];
type Words = OfExtension["status"];

/** A text of an author in the language of the console, "" for none. */
export function useSaid() {
  const { i18n } = useTranslation();
  return (words: Words) => (words ? sayIn(i18n.language, words) : "");
}

/**
 * The question before an action of an extension on a person. Its author writes what it allows and what
 * stays; the tool adds where, for whom, that it is noted, the name to type in a protected environment,
 * and a warning of its own where the author wrote nothing.
 */
export function PersonActionDialog({
  ids,
  environment,
  person,
  of,
  action,
  open,
  onClose,
  finalFocus,
  onDone,
  onSettled,
}: {
  ids: EnvironmentPlace;
  environment: Pick<Project["environments"][number], "name" | "protected" | "readByBrowser">;
  person: { id: string; name: string };
  of: OfExtension;
  action: OfExtension["actions"][number];
  open: boolean;
  onClose: () => void;
  finalFocus: () => HTMLElement | true;
  onDone: (done: PersonActionDone) => void;
  /** It ran, or may have: what the extensions say may have changed. */
  onSettled: () => void;
}) {
  const { t } = useTranslation("database");
  const said = useSaid();
  // Not kept in the cache once it is given: it may be the key of an account.
  const act = useActOnPerson({ mutation: { gcTime: 0, onSettled } });
  const extension = extensionName(extensionIdOf(of.extension));
  const name = said(action.name);
  const written = action.allows.length > 0;
  return (
    <TypedConfirmation
      open={open}
      onClose={onClose}
      finalFocus={finalFocus}
      title={t("person.act", { action: name, person: person.name })}
      name={environment.name}
      asksName={environment.protected}
      tone="warning"
      intro={t(written ? "person.allows" : "person.unsaidTitle", { extension })}
      lines={[
        ...(written ? action.allows.map(said) : [t("person.unsaid", { person: person.name })]).map(
          (text, index) => ({ key: `lost-${index}`, icon: KeyRound, name: text }),
        ),
        // Nothing of Local reaches the server, whose activity it is.
        ...(environment.readByBrowser
          ? []
          : [{ key: "noted", icon: History, name: t("person.noted") }]),
        ...action.keeps.map((text, index) => ({
          key: `kept-${index}`,
          icon: ShieldCheck,
          name: said(text),
          tag: t("person.keptTag"),
        })),
      ]}
      action={
        <>
          <KeyRound aria-hidden />
          {/* A name has up to 60 characters, and the title above has it whole. */}
          <span className="max-w-60 truncate">{name}</span>
        </>
      }
      failureSaid={(error) => {
        const problem = statusOf(error) === undefined ? "unreachable" : problemOf(error);
        // As the tool keeps the line of its activity then (maybeMade).
        if (problem === "unreachable" || problem === "failed" || problem === "incompatible") {
          return t("person.maybe", { why: PROBLEM[problem] });
        }
        return statusOf(error) === 404 ? t("person.actionGone") : errorMessage(error);
      }}
      onConfirm={async () => {
        const data = {
          id: person.id,
          applicationId: of.applicationId,
          extension: of.extension,
          action: action.key,
        };
        onDone(
          await act.mutateAsync({
            projectId: ids.projectId,
            environmentId: ids.environmentId,
            data,
          }),
        );
      }}
    />
  );
}
