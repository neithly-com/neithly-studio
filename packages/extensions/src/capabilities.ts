/**
 * The capabilities extensions offer one another (ADR 0091): a named, versioned contract such as
 * "a signed-in user", which an extension asks for without naming who gives it. Only the tool names
 * them in this version, so that every name has one meaning; a third party that wants another
 * extension asks for it by its id.
 *
 * A capability is not a hook point (ADR 0076): a hook point is a place where an extension plugs
 * in, a capability is a service that an extension gives to another.
 */
export const EXTENSION_CAPABILITIES = {
  /** `currentUser.id` is a stable string and the roles of the person are read from the table of the people. */
  "auth.user@1": {
    exclusive: false,
    label: { en: "A user sign-in", fr: "Une connexion d'utilisateur" },
  },
  /** The people sign in with a password they chose. */
  "auth.password@1": {
    exclusive: false,
    label: { en: "Sign-in with a password", fr: "Connexion par mot de passe" },
  },
} as const satisfies Record<string, { exclusive: boolean; label: { en: string; fr: string } }>;

export type ExtensionCapability = keyof typeof EXTENSION_CAPABILITIES;

export const isCapability = (name: string): name is ExtensionCapability =>
  Object.hasOwn(EXTENSION_CAPABILITIES, name);

/** The name of a capability as the console says it, in `language`; its id when unknown. */
export function capabilityLabel(name: string, language: "en" | "fr") {
  return isCapability(name) ? EXTENSION_CAPABILITIES[name].label[language] : name;
}

/** One extension at most may give an exclusive capability to an application. */
export const isExclusive = (name: string) =>
  isCapability(name) && EXTENSION_CAPABILITIES[name].exclusive;
