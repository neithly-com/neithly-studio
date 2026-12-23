import { Drawer } from "@base-ui/react/drawer";
import { List } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { GuideNav } from "#src/components/guide/guide-nav";
import { type GuidePage } from "#src/components/guide/guide-pages";
import { IconButton } from "#src/components/ui/icon-button";

/** The contents of the guide below `lg`, in a drawer from the left. */
export function GuideDrawer({ page, onSearch }: { page: GuidePage; onSearch: () => void }) {
  const { t } = useTranslation("shell");
  const [open, setOpen] = useState(false);
  return (
    <Drawer.Root open={open} onOpenChange={setOpen} swipeDirection="left">
      <Drawer.Trigger
        render={
          <IconButton size="icon-sm" variant="ghost" label={t("help.contents")}>
            <List aria-hidden />
          </IconButton>
        }
      />
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-black/50 motion-backdrop" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex">
          <Drawer.Popup className="flex h-dvh w-[min(18rem,calc(100vw-3.5rem))] motion-drawer-left flex-col overflow-y-auto border-r bg-sidebar p-3 pt-[calc(var(--safe-top)+0.75rem)] text-sidebar-foreground shadow-2xl outline-none">
            <Drawer.Title className="sr-only">{t("help.contents")}</Drawer.Title>
            <Drawer.Content>
              <GuideNav
                page={page}
                onFollow={() => setOpen(false)}
                onSearch={() => {
                  setOpen(false);
                  onSearch();
                }}
              />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
