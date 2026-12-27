import type { ChoicesFrom } from "./fields";
import { choicesOf } from "./fields";
import { made, type Part } from "./json";
import { DOCUMENT } from "./refs";

/**
 * The rows a picker lists: a table of the app, the people of the project, or the table marked with a
 * type of the extension, by its name (ADR 0100).
 */
export type PickerRows =
  | { table: string; label: string; value: string }
  | { tool: "people" }
  | { tool: "type"; type: string; extension?: string };

/** Rows of a table of the app that tell what a person has: their role, their profiles. */
export type PersonRows = { table: string; user: string; value: string };

/**
 * A row of a table of the app, chosen with a search (a person among its users). What is chosen
 * is not a setting: it is kept in the address of the page, under `name`.
 */
export function picker(
  name: string,
  label: string,
  rows:
    | { table: string; label: string; value?: string }
    | { tool: "people" }
    | { tool: "type"; type: string; extension?: string },
  placeholder?: string,
): Part {
  return {
    type: "picker",
    name,
    label,
    ...(placeholder === undefined ? {} : { placeholder }),
    rows:
      "tool" in rows ? rows : { table: rows.table, label: rows.label, value: rows.value ?? "id" },
  };
}

/** What a role and some profiles could do on Dev, counted by the app and read only. */
export function simulate<R, P = never>(
  title: string,
  options: {
    roles: ChoicesFrom<R>;
    profiles?: ChoicesFrom<P>;
    /** Gives the person to simulate through a picker of the screen, by its name. */
    personFrom?: string;
    roleFrom?: PersonRows;
    profilesFrom?: PersonRows;
    person?: boolean;
    /**
     * What the person chooses to simulate besides a role and profiles: a person and a group, each
     * one row of a table of the app (with `roleFrom` and `profilesFrom`, the person is theirs).
     */
    choose?: {
      person: { label: string; rows: PickerRows };
      group?: {
        label: string;
        rows: PickerRows;
        /** The folder of the extension that must be installed for it to be offered. */
        when?: string;
      };
    };
  },
): Part {
  const used = [options.roles.list[DOCUMENT]];
  if (options.profiles !== undefined) used.push(options.profiles.list[DOCUMENT]);
  return made(
    {
      type: "simulate",
      title,
      roles: choicesOf(options.roles),
      ...(options.profiles === undefined ? {} : { profiles: choicesOf(options.profiles) }),
      person: options.person ?? options.personFrom !== undefined,
      ...(options.personFrom === undefined ? {} : { personFrom: options.personFrom }),
      ...(options.roleFrom === undefined ? {} : { roleFrom: options.roleFrom }),
      ...(options.profilesFrom === undefined ? {} : { profilesFrom: options.profilesFrom }),
      ...(options.choose === undefined ? {} : { choose: chosen(options.choose) }),
    },
    used,
    [],
  );
}

type Choose = NonNullable<Parameters<typeof simulate>[1]["choose"]>;

function chosen(choose: Choose) {
  const { group } = choose;
  return {
    person: choose.person,
    ...(group === undefined
      ? {}
      : {
          group: {
            ...(group.when === undefined ? {} : { when: { extension: group.when } }),
            label: group.label,
            rows: group.rows,
          },
        }),
  };
}
