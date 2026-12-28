import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { useQuery } from "@tanstack/react-query";
import { type CSSProperties, useMemo } from "react";
import { useTranslation } from "react-i18next";

import {
  DocumentField,
  documentQuery,
  type Vars,
  type Where,
} from "#src/components/extension-screens/document-field";
import { ListView } from "#src/components/extension-screens/screen-list";
import { OpenProvider, useHasOpener } from "#src/components/extension-screens/screen-open";
import {
  ButtonView,
  DialogView,
  MenuView,
  TabsView,
} from "#src/components/extension-screens/screen-panels";
import {
  PickedProvider,
  pickersOf,
  useHasPicked,
} from "#src/components/extension-screens/screen-picked";
import { PickerView } from "#src/components/extension-screens/screen-picker";
import { SimulateView } from "#src/components/extension-screens/screen-simulate";
import { TableView } from "#src/components/extension-screens/screen-table";
import { TreeView } from "#src/components/extension-screens/screen-tree";
import { TypedTableView } from "#src/components/extension-screens/typed-table-view";
import { SCREEN_CARD } from "#src/components/extensions/settings-rows";
import { filling, isInstalled, readAt } from "#src/lib/extension-screens";
import { cn } from "#src/lib/utils";

/**
 * Draws the body of a screen with the closed vocabulary `ui@1` (ADR 0090). Nothing an extension
 * wrote runs: its words are drawn as text, and a component it names that the vocabulary lacks has
 * been refused before it reached here.
 */
export function ScreenBody({
  body,
  where,
  depth = 0,
  vars,
}: {
  body: readonly ExtensionScreenComponent[];
  where: Where;
  /** A slot opened in a slot is not drawn: one level only in v1. */
  depth?: number;
  /** What a dialog was opened for: the place of the card, for the paths of its fields. */
  vars?: Vars;
}) {
  // A screen has one place where dialogs and drawers open: the tabs and the dialogs share it.
  const content = body.map((component, index) => (
    <Part key={index} component={component} where={where} depth={depth} vars={vars} />
  ));
  // Memoised: the provider's value would otherwise change at every render of the screen.
  const pickers = useMemo(() => pickersOf(body), [body]);
  const inside = useHasOpener();
  const picked = useHasPicked();
  const opened = inside ? <>{content}</> : <OpenProvider>{content}</OpenProvider>;
  return picked ? opened : <PickedProvider pickers={pickers}>{opened}</PickedProvider>;
}

function Part({
  component,
  where,
  depth,
  vars,
}: {
  component: ExtensionScreenComponent;
  where: Where;
  depth: number;
  vars?: Vars | undefined;
}) {
  const { t, i18n } = useTranslation("screens");
  const say = (words: Parameters<typeof sayIn>[1]) => sayIn(i18n.language, words, where.messages);
  if (!isInstalled(where, "when" in component ? component.when : undefined)) return null;
  switch (component.type) {
    case "text":
      return <p className="text-sm text-muted-foreground">{say(component.text)}</p>;
    case "heading":
      return component.level === 1 ? (
        <h1 className="text-lg font-semibold">{say(component.text)}</h1>
      ) : (
        <h2 className="text-base font-semibold">{say(component.text)}</h2>
      );
    case "stack": {
      const widths = widthsOf(component.widths, component.columns);
      return (
        <div
          style={widths}
          className={cn(
            component.columns > 1
              ? [
                  "grid items-start gap-4",
                  widths !== undefined
                    ? "md:grid-cols-[var(--screen-columns)]"
                    : component.columns === 2
                      ? "md:grid-cols-2"
                      : "md:grid-cols-3",
                ]
              : component.direction === "row"
                ? "flex flex-wrap items-center gap-4"
                : "flex flex-col gap-4",
            component.panel && "rounded-xl border bg-card p-4",
          )}
          {...(component.panel ? SCREEN_CARD : {})}
        >
          <ScreenBody body={component.children} where={where} depth={depth} />
        </div>
      );
    }
    case "section":
      return (
        <section
          aria-label={say(component.title)}
          className={cn(
            "flex flex-col gap-3 rounded-xl border bg-card p-4",
            SECTION_EDGES[component.tone],
          )}
          {...SCREEN_CARD}
        >
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">{say(component.title)}</h2>
            {component.description !== undefined && (
              <p className="text-sm text-muted-foreground">{say(component.description)}</p>
            )}
          </div>
          <ScreenBody body={component.children} where={where} depth={depth} />
        </section>
      );
    case "if":
      return <IfView component={component} where={where} depth={depth} />;
    case "field":
      return <DocumentField component={component} where={where} vars={vars} />;
    case "table":
      return <TableView component={component} where={where} />;
    case "column":
      // A column is drawn by the table whose slot it fills, nowhere else.
      return null;
    case "badge":
      return (
        <span className={cn("w-fit rounded-md border px-1.5 text-xs", TONES[component.tone])}>
          {say(component.text)}
        </span>
      );
    case "callout":
      return (
        <div
          role="note"
          className={cn("rounded-md border px-3 py-2 text-sm", TONES[component.tone])}
        >
          {say(component.text)}
        </div>
      );
    case "typed-table":
      return <TypedTableView component={component} where={where} />;
    case "list":
      return <ListView component={component} where={where} />;
    case "simulate":
      return <SimulateView component={component} where={where} />;
    case "picker":
      return <PickerView component={component} where={where} />;
    case "tabs":
      return <TabsView component={component} where={where} depth={depth} />;
    case "button":
      return <ButtonView component={component} where={where} />;
    case "menu":
      return <MenuView component={component} where={where} />;
    case "dialog":
    case "drawer":
      return <DialogView component={component} where={where} />;
    case "tree":
      return <TreeView component={component} where={where} />;
    case "slot":
      return depth >= 1 ? null : (
        <>
          {filling(where.screens, component.at, component.mode).map((contribution) => (
            <section
              key={`${contribution.extension}/${contribution.screen.id}`}
              className="flex flex-col gap-3"
              aria-label={sayIn(i18n.language, contribution.screen.title, contribution.messages)}
            >
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold">
                  {sayIn(i18n.language, contribution.screen.title, contribution.messages)}
                </h3>
                <span className="rounded-md border px-1.5 text-xs text-muted-foreground">
                  {t("providedBy", { extension: contribution.extension })}
                </span>
              </div>
              <ScreenBody
                body={contribution.screen.body}
                where={{
                  ...where,
                  extension: contribution.extension,
                  messages: contribution.messages,
                }}
                depth={depth + 1}
              />
            </section>
          ))}
        </>
      );
  }
}

const TONES = {
  neutral: "text-muted-foreground",
  info: "border-status-running/40 text-status-running",
  success: "border-status-completed/40 text-status-completed",
  warning: "border-status-waiting/40 text-status-waiting",
  danger: "border-status-failed/40 text-status-failed",
} as const;

/** A colored edge says the tone of a section; a neutral one keeps the plain border. */
const SECTION_EDGES = {
  neutral: "",
  info: "border-l-4 border-l-status-running",
  success: "border-l-4 border-l-status-completed",
  warning: "border-l-4 border-l-status-waiting",
  danger: "border-l-4 border-l-status-failed",
} as const;

/** Columns of different widths: `[2, 1]` gives `2fr 1fr`, from the medium width up. */
function widthsOf(
  widths: number[] | undefined,
  columns: number,
): (CSSProperties & Record<string, string>) | undefined {
  if (widths === undefined || widths.length !== columns) return undefined;
  return { "--screen-columns": widths.map((width) => `${width}fr`).join(" ") };
}

/** Its children, only where the value of a document is the one asked: a setting that opens another. */
function IfView({
  component,
  where,
  depth,
}: {
  component: Extract<ExtensionScreenComponent, { type: "if" }>;
  where: Where;
  depth: number;
}) {
  const document = useQuery(documentQuery(where, component.document));
  if (!document.data) return null;
  const value = readAt(document.data.value, component.path);
  if (JSON.stringify(value) !== JSON.stringify(component.equals)) return null;
  return <ScreenBody body={component.children} where={where} depth={depth} />;
}
