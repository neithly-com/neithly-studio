import {
  ChevronDown,
  ChevronRight,
  type LucideIcon,
  SquareFunction,
  Table,
  Workflow,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ElementIndex } from "#src/api/generated/api.schemas";
import { BottomBlock } from "#src/components/bottom-block";
import { ExtensionTag, extensionOfPath } from "#src/components/extensions/extension-tag";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { type NamedType, useTypeOfTables } from "#src/components/table-types/table-types";
import { TypeTag } from "#src/components/table-types/type-tag";
import { CutText } from "#src/components/ui/cut-text";
import { extensionLabel, listedAs } from "#src/lib/extensions/workflow-element";
import { setElementsFolded, usePreference } from "#src/lib/preferences";
import { cn } from "#src/lib/utils";

type Element = ElementIndex["elements"][number];

const ORDER = ["workflow", "function", "event", "table"] as const;

/** The same icons as the « new » menu of the explorer, so a kind looks the same everywhere. */
const KIND_ICONS: Record<(typeof ORDER)[number], LucideIcon> = {
  workflow: Workflow,
  function: SquareFunction,
  event: Zap,
  table: Table,
};

const NONE: string[] = [];
/** What a row says: the name the code gives, else its identifier, else its file. */
const nameOf = (element: Element) =>
  (element.kind === "extension-workflow" && extensionLabel(element.label)) ||
  ("name" in element && element.name) ||
  ("slug" in element && element.slug) ||
  element.path.slice(element.path.lastIndexOf("/") + 1);

type Row = { element: Element; older: Element[] };

/**
 * The rows of one kind. The versions a workflow keeps share a slug and each has its file: they
 * make one row, the latest, with the older ones under it (#1321), where each used to be a row of
 * the same name, none of them numbered.
 */
function rowsOf(ofKind: Element[]): Row[] {
  const rows: Row[] = [];
  const bySlug = new Map<string, Row>();
  for (const element of ofKind) {
    const slug = element.kind === "workflow" ? element.slug : undefined;
    const group = slug === undefined ? undefined : bySlug.get(slug);
    if (group === undefined) {
      const row = { element, older: [] };
      rows.push(row);
      if (slug !== undefined) bySlug.set(slug, row);
    } else if (versionOf(element) > versionOf(group.element)) {
      group.older.push(group.element);
      group.element = element;
    } else {
      group.older.push(element);
    }
  }
  for (const row of rows) row.older.sort((a, b) => versionOf(b) - versionOf(a));
  return rows;
}

const versionOf = (element: Element) => (element.kind === "workflow" ? element.version : 0);

/**
 * A second explorer under the files (#495): the workflows, functions, events and tables of the
 * branch, drafts included, grouped by kind. Each row opens the file that declares it. Its height
 * is the one the viewer gives it by dragging its top edge, kept in this browser (the native
 * `resize` grip was too small to find, and was forgotten at each visit).
 */
export function ElementsExplorer({
  projectId,
  branch,
  selected,
  onOpen,
}: {
  projectId: string;
  branch: string;
  /** The file open. */
  selected: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const index = useIndexWithDrafts(projectId, branch);
  const elements = index.data?.elements;
  const types = useTypeOfTables(projectId, branch);
  const foldedKinds = usePreference((preferences) => preferences.elementsFolded[projectId]) ?? NONE;
  // Opening a file opens its group, so the viewer sees where they are. Only then: pressing the
  // title of that group folds it, as any other (it did nothing while a file of it was open).
  const opened = elements?.find((element) => element.path === selected);
  const kindOfSelected = opened && listedAs(opened);
  useEffect(() => {
    if (kindOfSelected !== undefined && foldedKinds.includes(kindOfSelected)) {
      setElementsFolded(
        projectId,
        foldedKinds.filter((other) => other !== kindOfSelected),
      );
    }
    // Only when the open file or its kind changes, never when the viewer folds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, kindOfSelected, projectId]);
  return (
    <BottomBlock title={t("elements.title")}>
      {elements === undefined ? (
        <p className="px-2 text-xs text-muted-foreground">{t("elements.reading")}</p>
      ) : elements.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">{t("elements.none")}</p>
      ) : (
        ORDER.map((kind) => {
          const ofKind = elements
            .filter((element) => listedAs(element) === kind)
            .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
          const rows = rowsOf(ofKind);
          const Icon = KIND_ICONS[kind];
          const folded = foldedKinds.includes(kind);
          return (
            rows.length > 0 && (
              <section key={kind} aria-label={t(`elements.kinds.${kind}`)}>
                <h3 className="text-xs font-medium text-muted-foreground">
                  <button
                    type="button"
                    aria-expanded={!folded}
                    onClick={() =>
                      setElementsFolded(
                        projectId,
                        foldedKinds.includes(kind)
                          ? foldedKinds.filter((other) => other !== kind)
                          : [...foldedKinds, kind],
                      )
                    }
                    className="flex w-full items-center gap-1.5 rounded px-2 pt-2 pb-0.5 text-left outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Icon aria-hidden className="size-3.5 shrink-0" />
                    {t(`elements.kinds.${kind}`)}
                    <span className="font-normal">· {rows.length}</span>
                    {/* At the right edge of the row, as the viewer asked. */}
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        "ml-auto size-3.5 shrink-0 transition-transform duration-fast",
                        folded && "-rotate-90",
                      )}
                    />
                  </button>
                </h3>
                <ul hidden={folded}>
                  {rows.map((row) => (
                    <ElementRow
                      key={`${row.element.path}:${row.element.at.from}`}
                      row={row}
                      type={
                        row.element.kind === "table" ? types.get(nameOf(row.element)) : undefined
                      }
                      selected={selected}
                      onOpen={onOpen}
                    />
                  ))}
                </ul>
              </section>
            )
          );
        })
      )}
    </BottomBlock>
  );
}

const VERSION_CHIP = "shrink-0 rounded-md border px-1.5 font-mono text-xs text-muted-foreground";

function ElementRow({
  row,
  type,
  selected,
  onOpen,
}: {
  row: Row;
  /** What a table is for, when it has a type. */
  type: NamedType | undefined;
  selected: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("editor");
  const { element, older } = row;
  const [open, setOpen] = useState(false);
  // The version being edited stays in view, whatever the toggle says.
  const shown = open || older.some((other) => other.path === selected);
  const tag = extensionOfPath(element.path);
  // The names line up with the title of their group, after its icon (pl-7); a row with the
  // toggle of its versions has it in that space, an older version sits further in.
  const versionRow = (item: Element, place: "plain" | "toggled" | "older") => (
    <CutText
      as="button"
      title={item.path}
      type="button"
      aria-current={item.path === selected || undefined}
      onClick={() => onOpen(item.path)}
      className={cn(
        "flex items-center gap-2 rounded-md py-1 pr-2 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent",
        place === "older" ? "ml-9 w-[calc(100%-2.25rem)] pl-0" : "min-w-0 flex-1",
        place === "plain" && "pl-7",
        place === "toggled" && "pl-0",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{nameOf(item)}</span>
      {item.kind === "workflow" && older.length > 0 && (
        <span
          className={cn(
            VERSION_CHIP,
            item === element && "border-primary/50 bg-primary/10 text-foreground",
          )}
        >
          {item === element
            ? t("elements.versionCurrent", { version: item.version })
            : t("elements.version", { version: item.version })}
        </span>
      )}
      {type && <TypeTag type={type} />}
      {item === element && tag !== undefined && <ExtensionTag id={tag} />}
    </CutText>
  );
  return (
    <li>
      {older.length === 0 ? (
        <div className="flex">{versionRow(element, "plain")}</div>
      ) : (
        <div className="flex items-center">
          <button
            type="button"
            aria-expanded={shown}
            aria-label={t(shown ? "elements.hideVersions" : "elements.showVersions", {
              name: nameOf(element),
            })}
            onClick={() => setOpen(!shown)}
            className="ml-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
          >
            <ChevronRight
              aria-hidden
              className={cn("size-3.5 transition-transform duration-fast", shown && "rotate-90")}
            />
          </button>
          {versionRow(element, "toggled")}
        </div>
      )}
      {shown && older.length > 0 && (
        <ul>
          {older.map((item) => (
            <li key={`${item.path}:${item.at.from}`}>{versionRow(item, "older")}</li>
          ))}
        </ul>
      )}
    </li>
  );
}
