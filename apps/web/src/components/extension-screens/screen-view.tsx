import { type ExtensionScreenComponent, type Messages, sayIn } from "@repo/schemas";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListDraftsQueryKey,
  getReadExtensionScreensQueryKey,
  writeExtensionDocument,
} from "#src/api/generated/api";
import { readShown } from "#src/components/new-element";
import { Button } from "#src/components/ui/button";
import { IconButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { Switch } from "#src/components/ui/switch";
import { dataPath, filling, readAt, type ScreenOf, writeAt } from "#src/lib/extension-screens";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** What a screen draws it with: the extension it belongs to, and where its data is read and written. */
interface Where {
  projectId: string;
  branch: string;
  extension: string;
  /** The texts of the extension whose screen is drawn. */
  messages: Messages;
  screens: readonly ScreenOf[];
}

/**
 * Draws the body of a screen with the closed vocabulary `ui@1` (ADR 0090). Nothing an extension
 * wrote runs: its words are drawn as text, and a component it names that the vocabulary lacks has
 * been refused before it reached here.
 */
export function ScreenBody({
  body,
  where,
  depth = 0,
}: {
  body: readonly ExtensionScreenComponent[];
  where: Where;
  /** A slot opened in a slot is not drawn: one level only in v1. */
  depth?: number;
}) {
  return (
    <>
      {body.map((component, index) => (
        <Part key={index} component={component} where={where} depth={depth} />
      ))}
    </>
  );
}

function Part({
  component,
  where,
  depth,
}: {
  component: ExtensionScreenComponent;
  where: Where;
  depth: number;
}) {
  const { t, i18n } = useTranslation("screens");
  const say = (words: Parameters<typeof sayIn>[1]) => sayIn(i18n.language, words, where.messages);
  switch (component.type) {
    case "text":
      return <p className="text-sm text-muted-foreground">{say(component.text)}</p>;
    case "heading":
      return component.level === 1 ? (
        <h1 className="text-lg font-semibold">{say(component.text)}</h1>
      ) : (
        <h2 className="text-base font-semibold">{say(component.text)}</h2>
      );
    case "stack":
      return (
        <div
          className={
            component.direction === "row"
              ? "flex flex-wrap items-center gap-4"
              : "flex flex-col gap-4"
          }
        >
          <ScreenBody body={component.children} where={where} depth={depth} />
        </div>
      );
    case "field":
      return <DocumentField component={component} where={where} />;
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
    case "list":
      return <ListView component={component} where={where} />;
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
  success: "border-status-success/40 text-status-success",
  warning: "border-status-waiting/40 text-status-waiting",
  danger: "border-status-failed/40 text-status-failed",
} as const;

type ListComponent = Extract<ExtensionScreenComponent, { type: "list" }>;

/**
 * Rows of an array of a document: one row per element, its fields reading and writing inside the
 * row, with an add and a remove when the screen asks. Every change is the whole document, saved as
 * a draft like a field.
 */
function ListView({ component, where }: { component: ListComponent; where: Where }) {
  const { t, i18n } = useTranslation("screens");
  const canWrite = useCanWrite();
  const { available, document, save } = useExtensionDocument(where, component.document);
  if (!available) return null;
  const read = document.data ? readAt(document.data.value, component.path) : undefined;
  const rows = Array.isArray(read) ? read.slice(0, component.maxItems) : [];
  return (
    <div className="flex flex-col gap-2">
      {document.isError && (
        <span role="alert" className="text-xs text-status-failed">
          {t("field.loadFailed")}
        </span>
      )}
      <ul className="flex flex-col divide-y rounded-md border">
        {rows.map((_row, index) => (
          // The index is the identity of a row of a document that has none of its own.
          // eslint-disable-next-line react/no-array-index-key
          <li key={index} className="flex items-center justify-between gap-4 px-3 py-2">
            <div className="flex flex-1 flex-wrap items-center gap-4">
              {component.item.map((field) => (
                <DocumentField
                  key={field.path}
                  where={where}
                  component={{
                    ...field,
                    document: component.document,
                    path: `${component.path}.${index}.${field.path}`,
                  }}
                />
              ))}
            </div>
            {component.removable && (
              <IconButton
                label={t("list.remove")}
                className="text-status-failed"
                disabled={!canWrite}
                onClick={() =>
                  void save(
                    component.path,
                    rows.filter((_, other) => other !== index),
                  )
                }
              >
                <Trash2 aria-hidden />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {component.add && (
        <Button
          className="w-fit"
          variant="outline"
          size="sm"
          disabled={!canWrite || rows.length >= component.maxItems}
          onClick={() => void save(component.path, [...rows, component.add?.default])}
        >
          {sayIn(i18n.language, component.add.label, where.messages)}
        </Button>
      )}
    </div>
  );
}

type FieldComponent = Extract<ExtensionScreenComponent, { type: "field" }>;

/** The file name of a document, as a screen names it: one plain `.json` file in `data/`. */
const DOCUMENT_FILE = /^[a-z0-9][a-z0-9-]*\.json$/;

/**
 * A document of the extension, read as the editor shows the file (its draft, else the branch) and
 * written back as a draft of the branch, never as a commit. It reaches only
 * `packages/<extension>/data/`, whichever file a screen names.
 */
function useExtensionDocument(where: Where, file: string) {
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  const path = DOCUMENT_FILE.test(file) ? dataPath(where.extension, file) : undefined;
  const key = ["extension-document", where.projectId, where.branch, path];
  const document = useQuery({
    queryKey: key,
    enabled: path !== undefined,
    queryFn: async () => {
      const shown = await readShown(where.projectId, where.branch, path ?? "");
      return shown
        ? { shown, value: JSON.parse(shown.text) as unknown }
        : { shown: null, value: {} };
    },
  });

  async function save(at: string, value: unknown) {
    if (!document.data) return;
    setFailed(false);
    try {
      // The tool makes the path from the extension and the file, and refuses a screen it hides.
      await writeExtensionDocument(where.projectId, {
        branch: where.branch,
        extension: where.extension,
        file,
        value: writeAt(document.data.value, at, value) as never,
      });
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({
          queryKey: getListDraftsQueryKey(where.projectId, { branch: where.branch }),
        }),
        client.invalidateQueries({
          queryKey: getReadExtensionScreensQueryKey(where.projectId, { branch: where.branch }),
        }),
      ]);
    } catch {
      setFailed(true);
    }
  }
  return { available: path !== undefined, document, save, failed };
}

function DocumentField({ component, where }: { component: FieldComponent; where: Where }) {
  const { t, i18n } = useTranslation("screens");
  // A reader sees the value, and cannot change it (ADR 0066).
  const canWrite = useCanWrite();
  const label = sayIn(i18n.language, component.label, where.messages);
  const {
    available,
    document,
    save: saveAt,
    failed,
  } = useExtensionDocument(where, component.document);
  if (!available) return null;
  const current = document.data ? readAt(document.data.value, component.path) : undefined;
  const save = (value: unknown) => saveAt(component.path, value);

  const id = `field-${where.extension}-${component.document}-${component.path}`;
  return (
    <div className="flex items-center justify-between gap-6">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {document.isError ? (
        <span role="alert" className="text-xs text-status-failed">
          {t("field.loadFailed")}
        </span>
      ) : component.control === "toggle" ? (
        <Switch
          id={id}
          checked={current === true}
          disabled={!document.data || !canWrite}
          onCheckedChange={(checked) => void save(checked)}
        />
      ) : component.control === "select" ? (
        <Select
          id={id}
          className="w-48"
          disabled={!document.data || !canWrite}
          value={typeof current === "string" ? current : ""}
          onChange={(event) => void save(event.target.value)}
        >
          {(component.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {sayIn(i18n.language, option.label, where.messages)}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={id}
          className="w-48"
          type={component.control === "number" ? "number" : "text"}
          disabled={!document.data || !canWrite}
          defaultValue={typeof current === "string" || typeof current === "number" ? current : ""}
          key={String(current)}
          onBlur={(event) =>
            void save(
              component.control === "number" ? Number(event.target.value) : event.target.value,
            )
          }
        />
      )}
      {failed && (
        <span role="alert" className="text-xs text-status-failed">
          {t("field.saveFailed")}
        </span>
      )}
    </div>
  );
}
