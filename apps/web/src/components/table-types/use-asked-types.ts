import { USERS_TYPE } from "@repo/element-index";
import { useState } from "react";

import type {
  AddProjectExtensionBodyTableTypesItem,
  ExtensionPreviewTableTypesItem,
} from "#src/api/generated/api.schemas";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { ownTables, targetsIn, useTableTypes } from "#src/components/table-types/table-types";
import { i18n } from "#src/i18n/i18n";
import {
  createdMatching,
  isComplete,
  linesOf,
  type MatchedTable,
  type Matching,
  matchingOf,
  matchOf,
  type NeedLine,
  type TargetOf,
  type Typed,
} from "#src/lib/data/table-matching";

/** A type an extension asks for, as the window that adds it asks it. */
export interface AskedType {
  type: ExtensionPreviewTableTypesItem;
  lines: NeedLine[];
  /** The table that has the type already: only what is new is asked of it. */
  typed: Typed | undefined;
  /** What is chosen, or offered; none while no table is. */
  matching: Matching | undefined;
  table: MatchedTable | undefined;
  targetOf: TargetOf;
  /** The table to create has the name of one of the project. */
  nameTaken: boolean;
  complete: boolean;
}

/** Whether a table that has the type says what an extension asks of it, all of it that it needs. */
const answers = ({ asked }: ExtensionPreviewTableTypesItem, typed: Typed) =>
  asked.every(({ extension, columns }) => {
    const own = typed.columns[extension.key];
    return own !== undefined && columns.every(({ name, optional }) => optional || own[name]);
  });

/**
 * What the extension being added asks of the tables of the project (ADR 0100), and what the person
 * chose. A type that a table has, with every answer there already, is not asked again.
 */
export function useAskedTypes({
  projectId,
  branch,
  asked,
  installed,
}: {
  projectId: string;
  branch: string;
  /** The types of the last preview. */
  asked: readonly ExtensionPreviewTableTypesItem[];
  /** On the branch already: a type it can do without was left out on purpose. */
  installed: boolean;
}) {
  const enabled = asked.length > 0;
  const read = useTableTypes(projectId, branch, { enabled });
  const index = useIndexWithDrafts(projectId, branch, { enabled });
  // What was chosen is of the tables of one branch: another one is asked again.
  const [choices, setChoices] = useState<{ branch: string; of: Record<string, Matching> }>();
  const chosen = choices?.branch === branch ? choices.of : {};
  const choose = (type: string, matching: Matching) =>
    setChoices((now) => ({
      branch,
      of: { ...(now?.branch === branch ? now.of : {}), [type]: matching },
    }));
  const known = read.types ?? [];
  const tables = ownTables(index.data?.elements);

  // A table that is gone is asked again: nothing could be matched to it.
  const typedOf = (type: string) =>
    known
      .find((each) => each.type === type)
      ?.tables.find((typed) => tables.some(({ name }) => name === typed.table));
  const toAsk = asked.filter((type) => {
    const typed = typedOf(type.type);
    return typed ? !answers(type, typed) : type.unique || !installed;
  });
  const ready = read.types !== undefined && index.data !== undefined;
  const types = toAsk.map((type): AskedType => {
    const typed = typedOf(type.type);
    const lines = linesOf(type, typed);
    const own = chosen[type.type];
    const table = tables.find(({ name }) => name === (own?.table ?? typed?.table));
    const targetOf = targetsIn(tables, known, {
      ...chosen,
      ...(own ? { self: own } : typed ? { self: { ...typed, created: false } } : {}),
    });
    const matching =
      own ??
      (typed && table ? matchingOf({ table, lines, typed, targetOf, adds: true }) : undefined);
    const nameTaken =
      matching?.created === true && tables.some(({ name }) => name === matching.table);
    return {
      type,
      lines,
      typed,
      matching,
      table: matching?.created ? undefined : table,
      targetOf,
      nameTaken,
      // A type made for several tables may have none yet.
      complete: matching ? isComplete(matching, lines) && !nameTaken : !type.unique,
    };
  });

  return {
    types,
    tables,
    ready,
    failed: !!read.error || index.failed,
    /** Why the types cannot be read, as the server answered. */
    error: read.error,
    retry: () => Promise.all([read.refetch(), index.retry()]),
    /** The types that a table of the project has, by table: it takes no other. */
    taken: new Map(known.flatMap((type) => type.tables.map(({ table }) => [table, type] as const))),
    complete: types.every(({ complete }) => complete),
    /** What the add is asked with. */
    matches: types.flatMap(
      ({ type, matching, lines, typed, complete }): AddProjectExtensionBodyTableTypesItem[] =>
        matching && complete ? [matchOf(type.type, matching, lines, { own: !typed })] : [],
    ),
    choose,
    /** A table of the project, or none to create one, for a type that has no table. */
    pick: ({ type, lines, targetOf }: AskedType, name: string | undefined) => {
      const table = tables.find((each) => each.name === name);
      const people = type.type === USERS_TYPE;
      const matching = table
        ? matchingOf({ table, lines, typed: undefined, targetOf, adds: true })
        : createdMatching(
            people ? i18n.t("tableTypes:usersTable") : type.type.slice(type.type.indexOf(":") + 1),
            lines,
            people ? [i18n.t("tableTypes:nameColumn")] : [],
          );
      choose(type.type, matching);
    },
  };
}
