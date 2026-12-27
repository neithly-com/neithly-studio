import { CircleAlert, FileText, Info, LogOut, Puzzle, Table2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionRemoval } from "#src/api/generated/api.schemas";
import { useAddressChanges } from "#src/components/extensions/address-changes";
import { useServerMessages } from "#src/components/extensions/server-messages";
import { type FoldGroup, type FoldItem, noteOf } from "#src/components/fold-list";
import { Checkbox } from "#src/components/ui/checkbox";
import { Select } from "#src/components/ui/select";

/** What the person chooses in the list, sent with the removal. */
export type RemovalChoice = {
  deleteTables: boolean;
  onDeleteTables: (deleteTables: boolean) => void;
  withDependants: boolean;
  onWithDependants: (withDependants: boolean) => void;
  busy: boolean;
};

/** What removing an extension does to the project, as the groups of the shared list. */
export function useRemovalGroups(choice: RemovalChoice) {
  const { t, i18n } = useTranslation("extensions");
  const { say } = useServerMessages();
  const addressesOf = useAddressChanges("remove");
  /** What an extension says of itself, in the language of the console, else in English. */
  const inWords = (text: string | Readonly<Record<string, string>>) =>
    typeof text === "string" ? text : (text[i18n.language] ?? text["en"] ?? "");
  const sentences = (removal: ExtensionRemoval, texts: readonly string[]) =>
    texts.map((text): FoldItem => ({ key: text, name: say(removal.said, text) }));

  /** What closes with it (ADR 0091): its sentence, then the rows it lists. */
  const stopsOf = ({ notices }: ExtensionRemoval) =>
    notices.flatMap(({ key, title, text, list }): FoldItem[] => [
      { key, name: inWords(title), note: inWords(text) },
      ...(list?.rows ?? []).map((row, at): FoldItem => {
        const [name = "", ...cells] = row.map(inWords);
        const tag = cells.pop();
        return {
          key: `${key} ${at}`,
          name,
          code: true,
          ...(cells.length === 0 ? {} : { note: cells.join(", ") }),
          ...(tag === undefined ? {} : { tag }),
        };
      }),
    ]);

  /**
   * Its own stay or go together: with several, one line above them holds the choice. Those of the
   * extensions removed along with it are always kept.
   */
  const tablesOf = ({ tables }: ExtensionRemoval): FoldItem[] => {
    const own = tables.filter((table) => table.own);
    const count = own.length;
    const { deleteTables, onDeleteTables, busy } = choice;
    const together = {
      note: t(deleteTables ? "remove.tablesDropped" : "remove.tablesKept", { count }),
      end: (name: string) => (
        <Select
          aria-labelledby={name}
          aria-describedby={noteOf(name)}
          className="w-36 shrink-0"
          value={deleteTables ? "delete" : "keep"}
          disabled={busy}
          onChange={(event) => onDeleteTables(event.target.value === "delete")}
        >
          <option value="keep">{t("remove.keep")}</option>
          <option value="delete">{t("remove.delete")}</option>
        </Select>
      ),
    };
    const lines = own.map(({ name }): FoldItem => ({ key: name, name, code: true }));
    const others = tables
      .filter((table) => !table.own)
      .map(({ name }): FoldItem => ({ key: name, name, code: true, note: t("remove.tableOther") }));
    const [only] = lines;
    if (only === undefined) return others;
    if (count === 1) return [{ ...only, ...together }, ...others];
    return [{ key: "", name: t("remove.tablesAll", { count }), ...together }, ...lines, ...others];
  };

  return (removal: ExtensionRemoval): FoldGroup[] => {
    const names = removal.neededBy.map(({ name }) => name).join(", ");
    const needed: FoldGroup = {
      id: "neededBy",
      label: t("remove.neededBy"),
      icon: Puzzle,
      color: "violet",
      items: removal.neededBy.map(({ key, name }) => ({ key, name, note: t("remove.needs") })),
      foot: (
        <label className="flex items-center gap-2 text-sm text-foreground">
          <Checkbox
            checked={choice.withDependants}
            disabled={choice.busy}
            onChange={(event) => choice.onWithDependants(event.target.checked)}
          />
          {t("remove.withDependants", { names })}
        </label>
      ),
    };
    if (removal.problems.length > 0) {
      return [
        {
          id: "problems",
          label: t("remove.problems"),
          icon: CircleAlert,
          color: "red",
          items: sentences(removal, removal.problems),
        },
        needed,
      ];
    }
    const gone = removal.files.filter(({ change }) => change === "removed");
    return [
      {
        id: "stops",
        label: t("remove.stops"),
        icon: LogOut,
        color: "amber",
        items: stopsOf(removal),
      },
      needed,
      addressesOf(removal),
      {
        id: "tables",
        label: t("remove.tables"),
        icon: Table2,
        color: "green",
        count: String(removal.tables.length),
        items: tablesOf(removal),
      },
      {
        id: "warnings",
        label: t("remove.warnings"),
        icon: Info,
        color: "slate",
        items: sentences(removal, removal.warnings),
      },
      {
        id: "files",
        label: t("remove.filesGone"),
        icon: FileText,
        color: "slate",
        folded: true,
        items: gone.map(({ path }) => ({ key: path, name: path, code: true })),
      },
    ];
  };
}
