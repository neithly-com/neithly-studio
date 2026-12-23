import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { getListPasskeysQueryKey, useListPasskeys, useRemovePasskey } from "#src/api/generated/api";
import { failureOf, makeAPasskey, passkeysAvailable } from "#src/components/accounts/passkeys";
import { errorMessage } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { Section } from "#src/components/settings-rows";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { Label } from "#src/components/ui/label";
import { usePreference } from "#src/lib/preferences";
import { announce } from "#src/lib/ui/announce";

/**
 * The passkeys of the account, in the preferences (ADR 0039): each with its name and its dates,
 * the form to make one, and a button to remove each. The key itself is never shown nor sent.
 */
export function PasskeysSection() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const query = useListPasskeys();
  const remove = useRemovePasskey();
  const dates = usePreference((preferences) => preferences.dates);
  const nameId = useId();
  const [name, setName] = useState("");
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<string>();
  const reload = () => queryClient.invalidateQueries({ queryKey: getListPasskeysQueryKey() });

  const make = async () => {
    setProblem(undefined);
    setMaking(true);
    try {
      const passkey = await makeAPasskey(name.trim());
      setName("");
      announce(t("passkeys.made", { name: passkey.name }));
      await reload();
    } catch (error) {
      setProblem(
        failureOf(error) === "cancelled"
          ? t("passkeys.cancelled")
          : t("passkeys.failed", { reason: errorMessage(error as Error) }),
      );
    } finally {
      setMaking(false);
    }
  };

  return (
    <Section title={t("passkeys.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{t("passkeys.hint")}</p>
      <QueryState query={query} loading={t("passkeys.loading")} error={t("passkeys.loadError")}>
        {({ passkeys }) =>
          passkeys.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">{t("passkeys.none")}</p>
          ) : (
            <ul className="divide-y">
              {passkeys.map((passkey) => (
                <li key={passkey.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex min-w-0 grow flex-col">
                    <span className="truncate text-sm font-medium">{passkey.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      <Trans
                        t={t}
                        i18nKey="passkeys.created"
                        context={dates}
                        components={{ date: <Time value={passkey.createdAt} /> }}
                      />{" "}
                      ·{" "}
                      {passkey.lastUsedAt ? (
                        <Trans
                          t={t}
                          i18nKey="passkeys.used"
                          context={dates}
                          components={{ date: <Time value={passkey.lastUsedAt} /> }}
                        />
                      ) : (
                        t("passkeys.neverUsed")
                      )}
                    </span>
                  </div>
                  <RemoveButton
                    label={t("passkeys.remove", { name: passkey.name })}
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate(
                        { passkeyId: passkey.id },
                        {
                          onSuccess: () => {
                            announce(t("passkeys.removed", { name: passkey.name }));
                            void reload();
                          },
                          onError: (error) =>
                            setProblem(
                              t("passkeys.removeFailed", {
                                reason: errorMessage(error as unknown as Error),
                              }),
                            ),
                        },
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
      <div className="flex flex-col gap-2 px-4 py-3">
        {passkeysAvailable() ? (
          <form
            className="flex flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              void make();
            }}
          >
            <Label htmlFor={nameId}>{t("passkeys.name")}</Label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Input
                id={nameId}
                aria-describedby={`${nameId}-hint`}
                value={name}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
                className="min-w-0 flex-1 max-sm:basis-full"
              />
              <Button type="submit" disabled={making || name.trim() === ""}>
                {t("passkeys.make")}
              </Button>
            </div>
            <p id={`${nameId}-hint`} className="mt-2 text-sm text-muted-foreground">
              {t("passkeys.nameHint")}
            </p>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">{t("passkeys.unavailable")}</p>
        )}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    </Section>
  );
}
