import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { Tabs } from "@base-ui/react/tabs";
import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Where } from "#src/components/extension-screens/document-field";
import { useOpener } from "#src/components/extension-screens/screen-open";
import { ScreenBody } from "#src/components/extension-screens/screen-view";
import { formContent } from "#src/components/page-frame";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { TabList } from "#src/components/ui/page-tabs";
import { filling } from "#src/lib/extension-screens";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

type Of<Type extends ExtensionScreenComponent["type"]> = Extract<
  ExtensionScreenComponent,
  { type: Type }
>;

const useSay = (where: Where) => {
  const { i18n } = useTranslation("screens");
  return (words: Parameters<typeof sayIn>[1]) => sayIn(i18n.language, words, where.messages);
};

/** The parts that make a settings form: rows to read and set, with the words around them. */
const SETTINGS_PARTS = new Set<ExtensionScreenComponent["type"]>([
  "text",
  "heading",
  "callout",
  "badge",
  "field",
  "typed-table",
]);

/**
 * Whether a body is only a settings form (parts of `SETTINGS_PARTS`, in sections and conditions):
 * a tab added to the tabs of another screen is then drawn in the column of a form, as the settings
 * of a project are, and the tabs that hold a grid keep the whole width of the page.
 */
function isSettingsBody(body: readonly ExtensionScreenComponent[]): boolean {
  return body.every((part) =>
    part.type === "section" || part.type === "if" || part.type === "stack"
      ? isSettingsBody(part.children)
      : SETTINGS_PARTS.has(part.type),
  );
}

/** Tabs that each hold a body of the screen: the one chosen is the only one drawn. */
export function TabsView({
  component,
  where,
  depth,
}: {
  component: Of<"tabs">;
  where: Where;
  depth: number;
}) {
  const say = useSay(where);
  const { i18n } = useTranslation("screens");
  // The screens other extensions plug into the slot of these tabs each add one, after the own ones.
  const added = component.extend
    ? filling(where.screens, component.extend.at, "multiple").map((each) => ({
        id: `${each.extension}/${each.screen.id}`,
        label: sayIn(i18n.language, each.screen.title, each.messages),
        body: each.screen.body,
        form: each.screen.width === "form" && isSettingsBody(each.screen.body),
        where: { ...where, extension: each.extension, messages: each.messages },
      }))
    : [];
  const tabs = [
    ...component.tabs.map((tab) => ({
      id: tab.id,
      label: say(tab.label),
      body: tab.body,
      form: false,
      where,
    })),
    ...added,
  ];
  const first = tabs[0]?.id ?? "";
  return (
    <Tabs.Root defaultValue={first} className="flex flex-col gap-4">
      <TabList
        label={say(component.label)}
        tabs={tabs.map((tab) => ({ value: tab.id, label: tab.label }))}
      />
      {tabs.map((tab) => (
        <Tabs.Panel
          key={tab.id}
          value={tab.id}
          className={cn("flex flex-col gap-3 outline-none", tab.form && formContent)}
        >
          <ScreenBody body={tab.body} where={tab.where} depth={depth} />
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}

/** A button that opens a dialog or a drawer of the same screen. It writes nothing itself. */
export function ButtonView({ component, where }: { component: Of<"button">; where: Where }) {
  const say = useSay(where);
  const { open } = useOpener();
  const canWrite = useCanWrite();
  return (
    <Button
      className="w-fit"
      variant={component.tone === "danger" ? "destructive" : "outline"}
      size="sm"
      // What it opens changes something: a reader has no use for it.
      disabled={!canWrite}
      onClick={() => open({ id: component.opens, vars: {} })}
    >
      {say(component.label)}
    </Button>
  );
}

export function MenuView({ component, where }: { component: Of<"menu">; where: Where }) {
  const say = useSay(where);
  const { open } = useOpener();
  const canWrite = useCanWrite();
  return (
    <MenuRoot>
      <Menu.Trigger
        disabled={!canWrite}
        render={<Button className="w-fit" variant="outline" size="sm" />}
      >
        {say(component.label)}
        <ChevronDown aria-hidden className="size-3.5" />
      </Menu.Trigger>
      <MenuPopup className="min-w-44">
        {component.items.map((item) => (
          <Menu.Item
            key={item.opens}
            className={cn(menuItem, item.tone === "danger" && "text-status-failed")}
            onClick={() => open({ id: item.opens, vars: {} })}
          >
            {say(item.label)}
          </Menu.Item>
        ))}
      </MenuPopup>
    </MenuRoot>
  );
}

/** A dialog or a drawer is drawn only while it is the one the screen has opened. */
export function DialogView({
  component,
  where,
}: {
  component: Of<"dialog"> | Of<"drawer">;
  where: Where;
}) {
  const say = useSay(where);
  const { opened, close } = useOpener();
  const { t } = useTranslation("screens");
  const open = opened?.id === component.id;
  const drawer = component.type === "drawer";
  const confirm = component.type === "dialog" ? component.confirm : undefined;
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => !next && close()}
      alert={confirm?.tone === "danger"}
      label={say(component.title)}
      className={cn(
        drawer
          ? "ml-auto h-svh max-h-none max-w-md rounded-none border-y-0 border-r-0"
          : "max-w-lg",
      )}
      viewportClassName={drawer ? "px-0 py-0" : undefined}
    >
      <div className="flex flex-col gap-4 p-5">
        <Dialog.Title className="text-base font-semibold">{say(component.title)}</Dialog.Title>
        <div className="flex flex-col gap-3">
          <ScreenBody body={component.body} where={where} depth={1} vars={opened?.vars ?? {}} />
        </div>
        <DialogActions className="mt-2">
          <Button variant="outline" size="sm" onClick={close}>
            {t("dialog.close")}
          </Button>
          {confirm && (
            <Button
              size="sm"
              variant={confirm.tone === "danger" ? "destructive" : "default"}
              onClick={() => {
                if (confirm.does === "remove-node") opened?.removeNode?.();
                close();
              }}
            >
              {say(confirm.label)}
            </Button>
          )}
        </DialogActions>
      </div>
    </DialogShell>
  );
}
