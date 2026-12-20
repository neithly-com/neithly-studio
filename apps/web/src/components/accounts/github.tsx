import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getStartGithubUrl, useReadGithubSignIn } from "#src/api/generated/api";
import { buttonVariants } from "#src/components/ui/button";
import { cn } from "#src/lib/utils";

/** Whether the tool has an OAuth App of GitHub (ADR 0039): without one, nothing of it is shown. */
export function useGithubEnabled() {
  return useReadGithubSignIn().data?.enabled === true;
}

/**
 * How the trip to GitHub ended, as the API says it in `?github=`: read once, when the page opens,
 * so that it stays said whatever the router does with the address next.
 */
export function useGithubResult() {
  const [result] = useState(() => new URLSearchParams(location.search).get("github") ?? undefined);
  return result;
}

/** A link to the trip: a navigation, not a request, as GitHub answers by redirects. */
export function GithubButton({
  intent,
  token,
  children,
  className,
}: {
  intent: "signin" | "link" | "invite";
  token?: string;
  children: string;
  className?: string;
}) {
  return (
    <a
      href={getStartGithubUrl({ intent, token })}
      className={cn(buttonVariants({ variant: "outline" }), "w-full", className)}
    >
      {children}
    </a>
  );
}

/** What the end of the trip says, in the words of `scope` (`shell:account`, `accounts:accept`…). */
export function GithubNotice({ result, keys }: { result: string | undefined; keys: string }) {
  const { t } = useTranslation();
  if (result === undefined) return null;
  const key = `${keys}.${result}`;
  // A result this page has no words for says nothing: the address could be written by anyone.
  const text = t(key, { defaultValue: "" });
  return text === "" ? null : (
    <p role="status" className="text-center text-sm text-muted-foreground">
      {text}
    </p>
  );
}
