import { Menu } from "@base-ui/react/menu";
import { type ExtensionScreenComponent, type Messages, sayIn } from "@repo/schemas";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, Circle, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListDraftsQueryKey,
  getReadExtensionScreensQueryKey,
  writeExtensionDocument,
} from "#src/api/generated/api";
import { readShown } from "#src/components/new-element";
import { IconButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { Select } from "#src/components/ui/select";
import { Switch } from "#src/components/ui/switch";
import { dataPath, readAt, type ScreenOf, writeAt } from "#src/lib/extension-screens";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** What a screen draws it with: the extension it belongs to, and where its data is read and written. */
export interface Where {
  projectId: string;
  branch: string;
  extension: string;
  /** The texts of the extension whose screen is drawn. */
  messages: Messages;
  screens: readonly ScreenOf[];
}

type FieldComponent = Extract<ExtensionScreenComponent, { type: "field" }>;

/** The file name of a document, as a screen names it: one plain `.json` file in `data/`. */
const DOCUMENT_FILE = /^[a-z0-9][a-z0-9-]*\.json$/;

/**
 * A document of the extension, read as the editor shows the file (its draft, else the branch) and
 * written back as a draft of the branch, never as a commit. It reaches only
 * `packages/<extension>/data/`, whichever file a screen names.
 */
/** The query of a document of an extension, shared by every field and table that reads it. */
export function documentQuery(
  where: Pick<Where, "projectId" | "branch" | "extension">,
  file: string,
) {
  const path = DOCUMENT_FILE.test(file) ? dataPath(where.extension, file) : undefined;
  return {
    queryKey: ["extension-document", where.projectId, where.branch, path],
    enabled: path !== undefined,
    queryFn: async () => {
      const shown = await readShown(where.projectId, where.branch, path ?? "");
      return shown
        ? { shown, value: JSON.parse(shown.text) as unknown }
        : { shown: null, value: {} };
    },
  };
}

export function useExtensionDocument(where: Where, file: string) {
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  const path = DOCUMENT_FILE.test(file) ? dataPath(where.extension, file) : undefined;
  const key = ["extension-document", where.projectId, where.branch, path];
  const document = useQuery(documentQuery(where, file));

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

export function DocumentField({ component, where }: { component: FieldComponent; where: Where }) {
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
  // An icon says what it is for in its own name and tooltip: no label beside it.
  const iconOnly = component.control === "choice";
  return (
    <div className={iconOnly ? "flex items-center" : "flex items-center justify-between gap-6"}>
      {!iconOnly && (
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
      )}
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
      ) : component.control === "choice" ? (
        <ChoiceIcon
          component={component}
          where={where}
          current={current}
          disabled={!document.data || !canWrite}
          onPick={(value) => void save(value)}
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

const ICONS = { eye: Eye, plus: Plus, pencil: Pencil, trash: Trash2, check: Check, circle: Circle };

const TONE_CLASS = {
  neutral: "border-border text-muted-foreground",
  info: "border-status-running/50 bg-status-running/10 text-status-running",
  success: "border-status-success/50 bg-status-success/10 text-status-success",
  warning: "border-status-waiting/50 bg-status-waiting/10 text-status-waiting",
  danger: "border-status-failed/50 bg-status-failed/10 text-status-failed",
} as const;

const MARKS = {
  dot: "rounded-full",
  triangle: "[clip-path:polygon(50%_0,100%_100%,0_100%)]",
  square: "rounded-[1px]",
} as const;

/**
 * A value among options, drawn as one icon: its tone, a corner mark and a dotted or struck look say
 * which option is chosen, and its tooltip says it in words. A click, or Enter on the focused icon,
 * opens the menu of the options (ADR 0090).
 */
function ChoiceIcon({
  component,
  where,
  current,
  disabled,
  onPick,
}: {
  component: FieldComponent;
  where: Where;
  current: unknown;
  disabled: boolean;
  onPick: (value: string) => void;
}) {
  const { i18n } = useTranslation("screens");
  const say = (words: Parameters<typeof sayIn>[1]) => sayIn(i18n.language, words, where.messages);
  const options = component.options ?? [];
  const chosen =
    options.find((each) => each.value === current) ?? options.find((each) => each.state === "none");
  const Icon = ICONS[component.icon ?? "circle"];
  const label = say(component.label);
  const said = chosen ? say(chosen.label) : "";
  const hint = chosen?.hint ? say(chosen.hint) : said;
  return (
    <MenuRoot>
      <Menu.Trigger
        disabled={disabled}
        render={
          <IconButton
            label={said ? `${label}: ${said}` : label}
            title={hint ? `${label} : ${hint}` : label}
            variant="outline"
            className={cn(
              "relative",
              chosen?.state === "none" || !chosen
                ? "border-dashed text-muted-foreground/60"
                : TONE_CLASS[chosen.tone ?? "neutral"],
              chosen?.state === "denied" && TONE_CLASS.danger,
            )}
          />
        }
      >
        {chosen?.state === "denied" ? <Ban aria-hidden /> : <Icon aria-hidden />}
        {chosen?.mark && (
          <span
            aria-hidden
            className={cn("absolute right-0.5 bottom-0.5 size-1.5 bg-current", MARKS[chosen.mark])}
          />
        )}
      </Menu.Trigger>
      <MenuPopup className="min-w-44">
        {options.map((each) => (
          <Menu.Item key={each.value} className={menuItem} onClick={() => onPick(each.value)}>
            <span className={cn("grow", TONE_CLASS[each.tone ?? "neutral"].split(" ").pop())}>
              {say(each.label)}
            </span>
            {each.value === chosen?.value && <Check aria-hidden className="size-3.5" />}
          </Menu.Item>
        ))}
      </MenuPopup>
    </MenuRoot>
  );
}
