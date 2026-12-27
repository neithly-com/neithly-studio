import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";

import {
  signInWithPasskey,
  startPasskey,
  startPasskeySignIn,
  useReadPasskeySignIn,
} from "#src/api/generated/api";
import { addPasskey } from "#src/api/generated/api";
import { statusOf } from "#src/lib/api-error";

// What the browser does for a passkey (ADR 0039): the API gives the options, the authenticator
// answers them (the browser asks the person), and the answer goes back to the API to check.

/**
 * Whether the server offers passkeys (`PASSKEYS=on`): while it does not, nothing of them is shown.
 * Also while the answer loads or fails: a hidden feature stays hidden rather than flashing in.
 */
export function usePasskeysEnabled() {
  return useReadPasskeySignIn().data?.enabled === true;
}

/** Whether this browser can use a passkey at all (a page over plain HTTP, or an old one, cannot). */
export const passkeysAvailable = () => browserSupportsWebAuthn();

/** What went wrong, in terms the pages turn into words. */
export type PasskeyFailure = "cancelled" | "unknown" | "failed";

export function failureOf(error: unknown): PasskeyFailure {
  // The person closed the prompt, or took too long: not a fault.
  if ((error as { name?: string }).name === "NotAllowedError") return "cancelled";
  if (statusOf(error) === 401) return "unknown";
  return "failed";
}

/** Sign in with a passkey: the account it belongs to, with its session cookie set by the API. */
export async function signInWithAPasskey() {
  const { challengeId, options } = await startPasskeySignIn();
  const response = await startAuthentication({ optionsJSON: options as never });
  return signInWithPasskey({ challengeId, response: response as never });
}

/** Make a passkey for the account signed in, under the name the person gave it. */
export async function makeAPasskey(name: string) {
  const { challengeId, options } = await startPasskey();
  const response = await startRegistration({ optionsJSON: options as never });
  return addPasskey({ challengeId, name, response: response as never });
}
