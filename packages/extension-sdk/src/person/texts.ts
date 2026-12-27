import { both, type Label } from "../extension/label";

/** A text the console shows of a person: one for every language, or one for each. */
export type Text = string | Label;

/** The longest each text may be: `extension build` names what is longer, and the application cuts it. */
export const MAX_ACTION_NAME = 60;
export const MAX_LINE = 200;
export const MAX_LINES = 5;
export const MAX_STATUS = 60;
export const MAX_DETAIL = 300;
export const MAX_COPY = 4000;

const cutTo = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most - 1)}…` : text;

/** A text in each language, no longer than `most`. */
export function shown(text: Text, most: number): Label {
  const { en, fr } = typeof text === "string" ? both(text) : text;
  return { en: cutTo(en, most), fr: cutTo(fr, most) };
}
