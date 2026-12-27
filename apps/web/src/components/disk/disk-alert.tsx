import { Link, useRouter } from "@tanstack/react-router";
import { ChevronRight, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useReadToolDisk } from "#src/api/generated/api";
import { guideLink } from "#src/components/guide/guide";
import { Button, buttonVariants } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { IconButton } from "#src/components/ui/icon-button";
import { formatTenths } from "#src/lib/format";

/** Where the guide says how to free space. */
const HOW = guideLink("installation", "when-the-disk-fills-up");

/** How often the room left is asked again. */
const EVERY_MS = 60_000;

/** The disk of the server, as the tool says it; a failed read keeps what was said last. */
export function useToolDisk() {
  return useReadToolDisk({ query: { refetchInterval: EVERY_MS, retry: false } }).data;
}

const gigabytes = (bytes: number) => formatTenths(bytes / 1e9);

/** The row of the almost full disk, in a list of errors and warnings: a way to the guide. */
export function DiskRow({ onFollow }: { onFollow: () => void }) {
  const { t } = useTranslation("shell");
  const disk = useToolDisk();
  if (disk?.level !== "low") return null;
  return (
    <section aria-label={t("disk.server")} className="border-b py-2 last:border-b-0">
      <h3 className="px-5 py-1 font-mono text-xs text-muted-foreground">{t("disk.server")}</h3>
      <Link
        {...HOW}
        onClick={onFollow}
        className="mx-3 flex items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted"
      >
        <TriangleAlert aria-hidden className="size-4 flex-none text-status-waiting" />
        <span className="min-w-0 flex-1">
          {t("disk.lowRow", {
            free: gigabytes(disk.free ?? 0),
            total: gigabytes(disk.total ?? 0),
          })}
        </span>
        <ChevronRight aria-hidden className="size-4 flex-none text-muted-foreground" />
      </Link>
    </section>
  );
}

/** The mark of the almost full disk in the top bar. */
export function DiskCounter() {
  const { t } = useTranslation("shell");
  const disk = useToolDisk();
  const [shown, setShown] = useState(false);
  // A page of a project, but its editor, has it as a row of its Activity menu.
  // The header is drawn once per page: the address read now is the page's. Drawn alone, outside
  // the app (a test of its look), it has none.
  const pathname = useRouter({ warn: false })?.state.location.pathname ?? "/";
  const rowInActivity =
    /^\/projects\/(?!new(\/|$))/.test(pathname) && !pathname.includes("/editor");
  if (disk?.level !== "low" || rowInActivity) return null;
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-haspopup="dialog"
        aria-label={t("disk.open")}
        // Where the page counts its errors and warnings, the disk is one of them: one counter.
        className="shrink-0 gap-1 tabular-nums [header:has([data-problems])_&]:hidden"
        onClick={() => setShown(true)}
      >
        <TriangleAlert aria-hidden className="size-4 text-status-waiting" />1
      </Button>
      <DialogShell
        open={shown}
        onOpenChange={setShown}
        label={t("disk.title")}
        placement="top"
        className="max-w-2xl"
      >
        <div className="flex flex-col gap-2 border-b p-5 pb-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{t("disk.title")}</h2>
            <IconButton label={t("disk.close")} onClick={() => setShown(false)}>
              <X aria-hidden />
            </IconButton>
          </div>
          <p className="text-sm text-muted-foreground">{t("disk.scope")}</p>
        </div>
        <DiskRow onFollow={() => setShown(false)} />
      </DialogShell>
    </>
  );
}

/** The height of the banner, for what sticks or fills the screen below it (`--header-h`). */
function measured(banner: HTMLElement | null) {
  if (!banner) return;
  const { style } = document.documentElement;
  const observer = new ResizeObserver(() =>
    style.setProperty("--banner-h", `${banner.offsetHeight}px`),
  );
  observer.observe(banner);
  return () => {
    observer.disconnect();
    style.removeProperty("--banner-h");
  };
}

/** Across the top of every page once the disk is full: what is typed now may be lost. */
export function DiskBanner() {
  const { t } = useTranslation("shell");
  if (useToolDisk()?.level !== "full") return null;
  return (
    // Opaque under its tint: it stays at the top while the page scrolls under it.
    <div ref={measured} role="alert" className="sticky top-0 z-20 bg-background">
      <div className="flex flex-wrap items-center gap-3 border-b border-destructive/40 bg-destructive/10 px-4 pt-[calc(var(--safe-top)+0.75rem)] pb-3 text-sm md:px-6">
        <TriangleAlert aria-hidden className="size-4.5 flex-none text-destructive" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t("disk.fullTitle")}</p>
          <p className="text-muted-foreground">{t("disk.fullText")}</p>
        </div>
        <Link {...HOW} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("disk.how")}
        </Link>
      </div>
    </div>
  );
}
