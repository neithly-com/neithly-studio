import { errorMessage } from "#src/components/form";
import { i18n } from "#src/i18n/i18n";

/** The refusals of the API on an import that the console says in its own words. */
const SAID = [
  "repository_not_found",
  "ref_not_found",
  "github_unavailable",
  "too_large",
  "links",
  "no_extension",
  "invalid_extension",
  "built_in",
  "id_taken",
  "kind_taken",
  "tool_too_old",
] as const;

/** Why GitHub, or the API, refused to read or install an extension, in a sentence. */
export function extensionRefusal(error: unknown) {
  const failed = error as Error & { status?: number; info?: { problem?: string } };
  const problem = failed.info?.problem;
  const known = SAID.find((each) => each === problem);
  if (
    known === "invalid_extension" ||
    known === "built_in" ||
    known === "id_taken" ||
    known === "kind_taken" ||
    known === "tool_too_old"
  ) {
    return i18n.t(`extensions:importDialog.problems.${known}`);
  }
  if (known !== undefined) {
    return i18n.t(`extensions:importDialog.refusals.${known}`);
  }
  return i18n.t("extensions:importDialog.refusals.other", { reason: errorMessage(failed) });
}
