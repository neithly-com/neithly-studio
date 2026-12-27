import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListApiKeysQueryKey,
  useCreateApiKey,
  useListApiKeys,
  useRevokeApiKey,
} from "#src/api/generated/api";
import { errorMessage, FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { SecretOnce } from "#src/components/secret-once";
import { Section } from "#src/components/settings-rows";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { Field } from "#src/components/ui/field";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { RequiredLabel } from "#src/components/ui/required-label";
import { Select } from "#src/components/ui/select";
import { usePreference } from "#src/lib/preferences";
import { announce } from "#src/lib/ui/announce";

/** What a key may do: read and write as the account does, or read only. */
type Access = "write" | "read";

/**
 * The API keys of the account (ADR 0051): each with its name, the start of
 * its text, whether it only reads, and its dates; the form to make one; a button to revoke each.
 * The text of a key is shown once, when it is made: the tool keeps only its hash.
 */
export function ApiKeysSection() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const query = useListApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const dates = usePreference((preferences) => preferences.dates);
  const nameId = useId();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<Access>("write");
  const [made, setMade] = useState<{ name: string; key: string }>();
  const [problem, setProblem] = useState<string>();
  const reload = () => queryClient.invalidateQueries({ queryKey: getListApiKeysQueryKey() });

  return (
    <Section title={t("apiKeys.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{t("apiKeys.hint")}</p>
      <QueryState query={query} loading={t("apiKeys.loading")} error={t("apiKeys.loadError")}>
        {({ apiKeys }) =>
          apiKeys.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">{t("apiKeys.none")}</p>
          ) : (
            <ul className="divide-y">
              {apiKeys.map((apiKey) => (
                <li key={apiKey.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex min-w-0 grow flex-col">
                    <span className="truncate text-sm font-medium">
                      {apiKey.name}
                      {apiKey.readOnly && (
                        <span className="ms-2 text-xs font-normal text-muted-foreground">
                          {t("apiKeys.readOnlyBadge")}
                        </span>
                      )}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <code>{apiKey.prefix}…</code> ·{" "}
                      <Trans
                        t={t}
                        i18nKey="apiKeys.created"
                        context={dates}
                        components={{ date: <Time value={apiKey.createdAt} /> }}
                      />{" "}
                      ·{" "}
                      {apiKey.lastUsedAt ? (
                        <Trans
                          t={t}
                          i18nKey="apiKeys.used"
                          context={dates}
                          components={{ date: <Time value={apiKey.lastUsedAt} /> }}
                        />
                      ) : (
                        t("apiKeys.neverUsed")
                      )}
                    </span>
                  </div>
                  <RemoveButton
                    label={t("apiKeys.revoke", { name: apiKey.name })}
                    disabled={revoke.isPending}
                    onClick={() =>
                      revoke.mutate(
                        { apiKeyId: apiKey.id },
                        {
                          onSuccess: () => {
                            announce(t("apiKeys.revoked", { name: apiKey.name }));
                            void reload();
                          },
                          onError: (error) =>
                            setProblem(
                              t("apiKeys.revokeFailed", {
                                reason: errorMessage(error),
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
      {made && (
        <div className="border-t px-4 py-3">
          <SecretOnce
            title={t("apiKeys.shownOnce", { name: made.name })}
            value={made.key}
            valueLabel={t("apiKeys.keyText")}
            copyLabel={t("apiKeys.copy")}
            onClose={() => setMade(undefined)}
          />
        </div>
      )}
      <div className="flex flex-col gap-2 border-t px-4 py-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setProblem(undefined);
            create.mutate(
              { data: { name: name.trim(), readOnly: access === "read" } },
              {
                onSuccess: (key) => {
                  setMade({ name: key.name, key: key.key });
                  setName("");
                  setAccess("write");
                  announce(t("apiKeys.made", { name: key.name }));
                  void reload();
                },
                onError: (error) =>
                  setProblem(t("apiKeys.failed", { reason: errorMessage(error) })),
              },
            );
          }}
        >
          {/* The name takes what the row leaves; the access and the button keep their size. */}
          <Field className="min-w-48 flex-1 basis-56">
            <RequiredLabel htmlFor={nameId}>{t("apiKeys.name")}</RequiredLabel>
            <Input
              id={nameId}
              placeholder={t("apiKeys.namePlaceholder")}
              value={name}
              required
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Select
            aria-label={t("apiKeys.access")}
            value={access}
            wrapperClassName="max-sm:w-full"
            onChange={(event) => setAccess(event.target.value as Access)}
          >
            <option value="write">{t("apiKeys.accessWrite")}</option>
            <option value="read">{t("apiKeys.accessRead")}</option>
          </Select>
          <Button type="submit" disabled={create.isPending || name.trim() === ""}>
            {t("apiKeys.make")}
          </Button>
        </form>
        <FormError message={problem} />
      </div>
    </Section>
  );
}
