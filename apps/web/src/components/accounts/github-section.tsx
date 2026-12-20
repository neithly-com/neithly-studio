import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getReadGithubAccountQueryKey,
  useReadGithubAccount,
  useUnlinkGithub,
} from "#src/api/generated/api";
import {
  GithubButton,
  GithubNotice,
  useGithubEnabled,
  useGithubResult,
} from "#src/components/accounts/github";
import { errorMessage } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { Section } from "#src/components/settings-rows";
import { Button } from "#src/components/ui/button";
import { announce } from "#src/lib/ui/announce";

/**
 * The GitHub account linked to the account, in the preferences (ADR 0039): to link one, which
 * is a trip to GitHub and back, and to unlink it. Nothing at all when the tool has no OAuth App.
 */
export function GithubSection() {
  const enabled = useGithubEnabled();
  return enabled ? <Linked /> : null;
}

function Linked() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const query = useReadGithubAccount();
  const unlink = useUnlinkGithub();
  const result = useGithubResult();
  const [problem, setProblem] = useState<string>();
  return (
    <Section title={t("github.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{t("github.hint")}</p>
      <QueryState query={query} loading={t("github.loading")} error={t("github.loadError")}>
        {({ login }) => (
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="grow text-sm font-medium">
              {login ? t("github.linked", { login }) : t("github.notLinked")}
            </span>
            <GithubButton intent="link" className="w-auto">
              {login ? t("github.relink") : t("github.link")}
            </GithubButton>
            {login && (
              <Button
                variant="outline"
                disabled={unlink.isPending}
                onClick={() =>
                  unlink.mutate(undefined, {
                    onSuccess: () => {
                      setProblem(undefined);
                      announce(t("github.unlinked"));
                      void queryClient.invalidateQueries({
                        queryKey: getReadGithubAccountQueryKey(),
                      });
                    },
                    onError: (error) =>
                      setProblem(
                        t("github.unlinkFailed", {
                          reason: errorMessage(error as unknown as Error),
                        }),
                      ),
                  })
                }
              >
                {t("github.unlink")}
              </Button>
            )}
          </div>
        )}
      </QueryState>
      <div className="px-4 pb-3">
        <GithubNotice result={result} keys="settings:github.results" />
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    </Section>
  );
}
