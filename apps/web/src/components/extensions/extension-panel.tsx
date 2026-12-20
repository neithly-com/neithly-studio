import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AppWindow,
  ArrowUpCircle,
  Check,
  FolderOpen,
  GitBranch,
  Package,
  Plus,
  Puzzle,
  Sparkles,
  TriangleAlert,
  Wrench,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListAppKindsQueryKey,
  getListExtensionsQueryKey,
  installExtension,
  removeExtension,
  useReadExtensionSources,
} from "#src/api/generated/api";
import type { ExtensionItem, Marketplace, Project } from "#src/api/generated/api.schemas";
import { AddModuleDialog } from "#src/components/extensions/add-module-dialog";
import { ExtensionMark, projectsOf, TierBadge } from "#src/components/extensions/extension-look";
import { extensionRefusal } from "#src/components/extensions/extension-refusal";
import { listingOf } from "#src/components/extensions/listing";
import { errorMessage } from "#src/components/form";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { DrawerEdge, useDrawerWidth } from "#src/components/ui/drawer-edge";
import { IconButton, RemoveButton } from "#src/components/ui/icon-button";
import { textLink } from "#src/components/ui/text-link";
import { projectLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** What changes once an extension is installed, updated or removed: the list, and the kinds. */
export function useExtensionsChanged() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListExtensionsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListAppKindsQueryKey() }),
    ]);
}

/**
 * The detail of an extension, in a side panel over the right of the page (as a row of a table
 * has): what it brings, the tools it downloads, where it comes from, the applications that use it,
 * a newer version of its repository to update to, and its removal, refused while it is used.
 */
export function ExtensionPanel({
  extension,
  marketplace,
  project,
  onClose,
}: {
  /** Undefined when the address names one that is not installed (anymore). */
  extension: ExtensionItem | undefined;
  /** The marketplace, once read: what it says of this extension. */
  marketplace?: Marketplace | undefined;
  /** The project open in the sidebar, whose applications a module can be added to. */
  project: Project | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const heading = useRef<HTMLHeadingElement>(null);
  const size = useDrawerWidth("extension");
  const id = extension?.id;

  // Another extension: the focus on its name, from which Tab goes through its panel.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [id]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const title = extension?.name ?? t("title");
  return (
    <section
      aria-labelledby="extension-panel"
      className="fixed top-(--header-h) right-0 bottom-0 z-20 flex w-[min(var(--pane-w,26rem),calc(100vw-2rem))] flex-col border-l bg-card pr-(--safe-right) pb-(--safe-bottom) shadow-[-16px_0_40px_-8px_var(--pane-shadow)] [--pane-shadow:var(--edge-shadow)] dark:[--pane-shadow:oklch(0_0_0/0.85)]"
      style={size.width === undefined ? undefined : { width: size.width }}
    >
      <DrawerEdge label={t("panel.width")} size={size} />
      <div className="flex items-start gap-3 border-b p-3">
        {extension && <ExtensionMark extension={extension} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2
            ref={heading}
            id="extension-panel"
            tabIndex={-1}
            className="truncate text-base font-semibold outline-none"
            title={title}
          >
            {title}
          </h2>
          {extension && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs">{extension.version}</span>
              <TierBadge tier={extension.tier} />
            </div>
          )}
        </div>
        <IconButton size="icon-sm" label={t("common:actions.close")} onClick={onClose}>
          <X aria-hidden />
        </IconButton>
      </div>
      {extension ? (
        <PanelBody
          key={extension.id}
          extension={extension}
          listing={listingOf(extension, marketplace)}
          project={project}
          onRemoved={onClose}
        />
      ) : (
        <p className="p-3 text-sm text-muted-foreground">{t("panel.missing")}</p>
      )}
    </section>
  );
}

function PanelBody({
  extension,
  listing,
  project,
  onRemoved,
}: {
  extension: ExtensionItem;
  listing: ReturnType<typeof listingOf>;
  project: Project | undefined;
  onRemoved: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const { source } = extension;
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-3" data-scroll="">
      {listing?.revoked && (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {extension.uses.length > 0
            ? t("market.revokedUsed", { version: extension.version, count: extension.uses.length })
            : t("market.revoked", { version: extension.version })}
        </p>
      )}
      {listing?.listed === false && (
        <p className="text-xs text-muted-foreground">{t("market.unlistedHint")}</p>
      )}
      {extension.description !== null && <p className="text-sm">{extension.description}</p>}

      <Part title={t("panel.brings")} icon={Sparkles}>
        <ul className="flex flex-col gap-1.5 text-sm">
          <li className="flex items-center gap-2">
            <Puzzle aria-hidden className="size-4 shrink-0 text-primary" />
            {extension.language !== null && extension.family !== null
              ? t("panel.kind", {
                  language: extension.language,
                  family: t(`family.${extension.family}`),
                })
              : t("panel.module", { targets: extension.targets.join(", ") })}
          </li>
          <li className="flex items-center gap-2 text-muted-foreground">
            <Check
              aria-hidden
              className={cn(
                "size-4 shrink-0",
                extension.model ? "text-status-success" : "opacity-0",
              )}
            />
            {extension.model ? t("panel.model") : t("panel.noModel")}
          </li>
        </ul>
        {extension.type === "module" &&
          (project ? (
            <>
              <Button size="sm" className="self-start" onClick={() => setAdding(true)}>
                <Plus aria-hidden />
                {t("add.open", { project: project.name })}
              </Button>
              <AddModuleDialog
                extension={extension}
                project={project}
                open={adding}
                onOpenChange={setAdding}
              />
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t("add.openProject")}</p>
          ))}
      </Part>

      <Part title={t("panel.tools")} icon={Wrench}>
        {extension.tools.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("panel.noTools")}</p>
        ) : (
          <>
            <ul className="flex flex-wrap gap-1.5">
              {extension.tools.map((tool) => (
                <li
                  key={tool.name}
                  className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs"
                >
                  <Package aria-hidden className="size-3.5 text-muted-foreground" />
                  <span className="font-medium">{tool.name}</span>
                  <span className="font-mono text-muted-foreground">{tool.version}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t("panel.toolsHint")}</p>
          </>
        )}
      </Part>

      <Part title={t("panel.uses")} icon={AppWindow}>
        <Uses extension={extension} />
      </Part>

      <Part title={t("panel.source")} icon={GitBranch}>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
          <Row label={t("panel.repository")}>
            <a
              href={`https://github.com/${source.repository}`}
              target="_blank"
              rel="noreferrer"
              className={cn(textLink, "font-mono")}
            >
              {source.repository}
            </a>
          </Row>
          <Row label={t("panel.folder")}>
            <span className="font-mono">{source.folder || t("panel.root")}</span>
          </Row>
          <Row label={t("panel.ref")}>
            <span className="font-mono">{source.ref}</span>
          </Row>
          <Row label={t("panel.commit")}>
            <span className="font-mono" title={source.commit}>
              {source.commit.slice(0, 7)}
            </span>
          </Row>
          <Row label={t("panel.installedAt")}>
            <Time value={source.installedAt} />
          </Row>
        </dl>
        <Update extension={extension} source={source} />
      </Part>

      <Uninstall extension={extension} onRemoved={onRemoved} />
    </div>
  );
}

/** A part of the panel, under a small heading with its icon. */
function Part({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Wrench;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3
        id={id}
        className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        <Icon aria-hidden className="size-3.5" />
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </>
  );
}

/** The applications that use it, under their project, each project a link to it. */
function Uses({ extension }: { extension: ExtensionItem }) {
  const { t } = useTranslation("extensions");
  if (extension.uses.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("panel.noUses")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {projectsOf(extension).map((project) => (
        <li key={project.projectId} className="flex flex-col gap-1 rounded-lg border p-2.5">
          <Link
            {...projectLink(project.projectSlug)}
            aria-label={t("panel.openProject", { name: project.projectName })}
            className={cn(textLink, "flex items-center gap-1.5 text-sm font-medium")}
          >
            <FolderOpen aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{project.projectName}</span>
          </Link>
          <ul className="flex flex-col gap-0.5 pl-5.5">
            {extension.uses
              .filter((use) => use.projectId === project.projectId)
              .map((use) => (
                <li key={use.applicationId} className="flex items-baseline gap-2 text-sm">
                  <span className="truncate">{use.applicationName}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    apps/{use.folder}
                  </span>
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/**
 * A newer version of the same folder of its repository (its latest tag, else its default branch),
 * read as the panel opens, and the button that installs it in place of this one.
 */
function Update({
  extension,
  source,
}: {
  extension: ExtensionItem;
  source: ExtensionItem["source"];
}) {
  const { t } = useTranslation("extensions");
  const changed = useExtensionsChanged();
  const latest = useReadExtensionSources(
    { repository: source.repository },
    { query: { retry: false, staleTime: 60_000 } },
  );
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ done: boolean; text: string }>();

  if (latest.isPending) {
    return <p className="text-xs text-muted-foreground">{t("panel.checking")}</p>;
  }
  if (latest.data === undefined) {
    return (
      <p className="text-xs text-muted-foreground">
        {t("panel.checkFailed", { reason: extensionRefusal(latest.error) })}
      </p>
    );
  }
  const found = latest.data.extensions.find(
    (candidate) => candidate.folder === source.folder && candidate.id === extension.id,
  );
  // The latest version, or, when this tool is too old for it, the latest one it accepts.
  const offered =
    found?.version != null && found.problem === null
      ? { ref: latest.data.ref, version: found.version }
      : found?.problem === "tool_too_old"
        ? (found.compatible ?? undefined)
        : undefined;
  const newer =
    offered !== undefined && offered.version !== extension.version ? offered : undefined;

  const update = async () => {
    setBusy(true);
    setSaid(undefined);
    try {
      const installed = await installExtension({
        repository: source.repository,
        folder: source.folder,
        ref: newer!.ref,
      });
      await changed();
      setSaid({ done: true, text: t("panel.updated", { version: installed.version }) });
    } catch (error) {
      setSaid({ done: false, text: extensionRefusal(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {newer === undefined ? (
        <p className="text-status-success flex items-center gap-1.5 text-xs">
          <Check aria-hidden className="size-3.5" />
          {t("panel.upToDate")}
        </p>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
          <Button size="sm" className="self-start" disabled={busy} onClick={() => void update()}>
            <ArrowUpCircle aria-hidden />
            {busy ? t("panel.updating") : t("panel.update", { version: newer.version })}
          </Button>
          <p className="text-xs text-muted-foreground">{t("panel.updateHint")}</p>
        </div>
      )}
      {found?.problem === "tool_too_old" && found.version !== null && (
        <p className="text-xs text-muted-foreground">
          {t("panel.newestNeedsTool", { version: found.version })}
        </p>
      )}
      <p
        role={said?.done === false ? "alert" : "status"}
        className={cn(
          "text-xs empty:hidden",
          said?.done === false ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {said?.text}
      </p>
    </div>
  );
}

/**
 * Its removal: a red trash, refused while an application uses it, with why beside it; asked once in a dialog, since its folder goes (it can be imported again).
 */
function Uninstall({ extension, onRemoved }: { extension: ExtensionItem; onRemoved: () => void }) {
  const { t } = useTranslation(["extensions", "common"]);
  const changed = useExtensionsChanged();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const why =
    extension.uses.length > 0
      ? t("panel.uninstallUsed", { count: extension.uses.length })
      : undefined;
  const label = t("panel.uninstall", { name: extension.name });

  const remove = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await removeExtension(extension.id);
      setOpen(false);
      onRemoved();
      await changed();
    } catch (error) {
      const failed = error as Error & { status?: number };
      if (failed.status === 404) {
        setOpen(false);
        onRemoved();
        await changed();
        return;
      }
      setFailure(t("uninstall.failed", { reason: errorMessage(failed) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-auto flex items-center gap-2 border-t pt-3">
      <RemoveButton
        size="icon-sm"
        label={label}
        disabled={why !== undefined}
        onClick={() => setOpen(true)}
      />
      <span className="text-xs text-muted-foreground">{why ?? label}</span>
      <DialogShell
        alert
        open={open}
        onOpenChange={(next) => {
          if (!busy) {
            setOpen(next);
            setFailure(undefined);
          }
        }}
        className="flex max-w-[27.5rem] flex-col gap-4 p-5"
      >
        <Dialog.Title className="text-base font-semibold">
          {t("uninstall.title", { name: extension.name })}
        </Dialog.Title>
        <Dialog.Description className="text-sm">
          {t("uninstall.text", {
            repository: extension.source.repository,
          })}
        </Dialog.Description>
        {failure !== undefined && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
            {busy ? t("uninstall.busy") : t("uninstall.confirm")}
          </Button>
        </div>
      </DialogShell>
    </div>
  );
}
