import type { ReactNode } from "react";

import { i18n } from "#src/i18n/i18n";
import { SOURCE_WORDS } from "#src/i18n/source";
import { answeredInfo, statusOf } from "#src/lib/api-error";
import { cn } from "#src/lib/utils";
// What the forms of the console say of a failure. TanStack Form is in app-form.tsx: a page that
// imports only these does not load it.

/** What a form says when the server cannot be reached. */
export function unreachable() {
  return i18n.t("common:failed.unreachable");
}

/** The message of an error of the API, which the generated client keeps as `info`. */
function apiMessage(info: unknown) {
  const message = (info as { message?: unknown } | undefined)?.message;
  return [message]
    .flat()
    .filter((part) => typeof part === "string")
    .join(" ");
}

/**
 * The refusal of the API said in the language of the console. The server sends a `problem` code
 * and its `values` (`refuse` in `apps/api/src/refusals.ts`); its `message` is English, for the
 * callers that are not this console.
 */
function refusalWords(info: unknown) {
  const { problem, values } = (info ?? {}) as { problem?: unknown; values?: unknown };
  if (typeof problem !== "string" || !Object.hasOwn(SOURCE_WORDS.errors.refusal, problem)) {
    return undefined;
  }
  return i18n.t(`errors:refusal.${problem as keyof typeof SOURCE_WORDS.errors.refusal}`, {
    ...(typeof values === "object" ? values : {}),
  });
}

/**
 * What to say of a failure: why the server refused (an error with a `status`, as the generated
 * client and `dataOf` throw), or that it could not be reached (a failed fetch, a bug).
 */
export function errorMessage(error: unknown) {
  const status = statusOf(error);
  if (status === undefined) {
    return unreachable();
  }
  const info = answeredInfo(error);
  return (
    refusalWords(info) ||
    (error instanceof Error && error.message) ||
    apiMessage(info) ||
    i18n.t("common:failed.status", { status })
  );
}

/** What the server refused, said next to the form. */
export function FormError({
  message,
  size = "sm",
  icon,
  className,
}: {
  message: ReactNode;
  /** `xs` beside a field or in a narrow panel; `inherit` in a block that sets its own size. */
  size?: "sm" | "xs" | "inherit";
  /** Drawn before the message, for a refusal that stands on its own in a page. */
  icon?: ReactNode;
  className?: string | undefined;
}) {
  return message ? (
    <p
      role="alert"
      className={cn(
        "text-destructive",
        size === "xs" && "text-xs",
        size === "sm" && "text-sm",
        icon !== undefined && "flex items-start gap-2",
        className,
      )}
    >
      {icon}
      {message}
    </p>
  ) : null;
}
