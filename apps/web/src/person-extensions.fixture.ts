import type { PersonActionDone, PersonExtensions } from "#src/api/generated/api.schemas";
import { MAIN_API } from "#src/test-fixtures";

// A person of a table of the project, and what two extensions say of them (ADR 0100).

export const LINK = "https://boutique.example/acces/k7Qm2x";
const both = (fr: string) => ({ en: `(en) ${fr}`, fr });
const text = (name: string, primaryKey = false) => ({
  name,
  type: "text",
  notNull: true,
  hasDefault: false,
  primaryKey,
});
export const clients = {
  name: "clients",
  columns: [text("id", true), text("prenom"), text("nom")],
  primaryKey: ["id"],
  foreignKeys: [],
  people: { id: "id", displayName: ["prenom", "nom"], blocked: [] },
};
export const row = { id: "lea", prenom: "Léa", nom: "Morel" };

export const accessLink = {
  key: "create-an-access-link",
  name: both("Créer un lien d'accès"),
  allows: [both("Qui l'ouvre entre dans son compte et choisit un nouveau mot de passe.")],
  keeps: [both("Son mot de passe actuel, tant que le lien n'a pas servi.")],
};
const extension = (key: string, status: string, more = {}) => ({
  applicationId: MAIN_API,
  extension: key,
  status: both(status),
  detail: null,
  failed: false,
  actions: [],
  ...more,
});
export const basicAuth = extension("neithly-com--basic-auth", "Mot de passe choisi", {
  detail: both("Mot de passe oublié ? Un lien d'accès lui permet d'en choisir un autre."),
  actions: [accessLink],
});
export const LEA: PersonExtensions = {
  person: { id: "lea", name: "Léa Morel" },
  extensions: [basicAuth, extension("neithly-com--scope", "Groupe : Nord")],
  unanswered: [],
  admins: [],
};
export const DONE: PersonActionDone = {
  status: both("Lien créé, valable 24 h"),
  detail: both("À envoyer à Léa Morel, qui y choisira son mot de passe. Il ne sert qu'une fois."),
  copy: LINK,
};
