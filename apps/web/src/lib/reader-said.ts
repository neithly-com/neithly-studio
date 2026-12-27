import { i18n } from "#src/i18n/i18n";

/**
 * What the reader of an environment said of a failed call, in the language of the console, to
 * follow the problem it names ("Clé refusée"): `undefined` when the problem already says it all.
 * The reader's own sentences are English (the API, the MCP and the logs share them), so the
 * ones it gives are matched here; any other message is shown as it came.
 * What would lift this: codes with their values in `@repo/environment-reader`, said by `words.json`.
 */
export function readerSaid(message: string): string | undefined {
  if (message.startsWith("The admin API refuses this key")) return undefined;
  if (message.startsWith("The admin API is closed")) return undefined;
  const slow = /^.+ did not answer within (\d+(?:\.\d+)?) s$/.exec(message);
  if (slow) return i18n.t("environments:reader.slow", { seconds: slow[1] });
  const lost = /^.+ cannot be reached: (.+)$/.exec(message);
  if (lost) return lost[1];
  const redirect = /^The admin API answered (\d{3}), a redirect to (.+?): the platform/.exec(
    message,
  );
  if (redirect) {
    return i18n.t("environments:reader.redirect", { status: redirect[1], to: redirect[2] });
  }
  const answered = /^The admin API answered (\d{3})$/.exec(message);
  if (answered) return i18n.t("environments:reader.answered", { status: answered[1] });
  return message;
}
