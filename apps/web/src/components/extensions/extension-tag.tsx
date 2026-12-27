import { Blocks } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useListProjectExtensions } from "#src/api/generated/api";
import { tagColorOf } from "#src/components/extensions/extension-look";
import { Tooltip } from "#src/components/ui/tooltip";
import { useApplicationsRead } from "#src/lib/applications-read";
import { cn } from "#src/lib/utils";

/** The name of an extension of its id: `neithly-com/basic-auth` is `basic-auth`. */
export const extensionName = (id: string) => id.slice(id.indexOf("/") + 1);

/**
 * The extension whose package holds a file of a project, by its path: a module writes only in
 * `packages/<owner>--<name>` (ADR 0051), so `packages/neithly-com--basic-auth/src/user.table.ts`
 * is of `neithly-com/basic-auth`. None for any other file.
 */
export function extensionOfPath(path: string) {
  const match = /^packages\/([a-z0-9][a-z0-9-]*?)--([^/]+)\//.exec(path);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

/** The shape of a tag, whatever its colour. */
export const TAG_SHAPE =
  "inline-flex max-w-full shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium";

/** How the tag of an extension looks: its colour, the same everywhere. */
export function tagLook(id: string) {
  const color = tagColorOf(id);
  return cn(TAG_SHAPE, color.tint, color.text);
}

/**
 * The tag of what an extension brought into the project (a table, later a route or a node): its
 * name on the colour of that extension, so that a table of the project's own is told from one the
 * code of an extension wrote (R56, 21 Dec feedback).
 */
export function ExtensionTag({ id, className }: { id: string; className?: string }) {
  const { t } = useTranslation("extensions");
  return (
    <Tooltip content={t("tag.of", { name: extensionName(id) })}>
      <span className={cn(tagLook(id), className)}>
        <Blocks aria-hidden className="size-3 shrink-0" />
        <span className="truncate">{extensionName(id)}</span>
      </span>
    </Tooltip>
  );
}

/**
 * The extensions of a branch of a project, as its lock files say. Empty while they are read, or
 * when they cannot be: what an extension brought then reads as the project's own, which a tag,
 * decoration only, accepts.
 */
function useBranchExtensions(projectId: string, branch: string | null | undefined) {
  // An environment that follows no branch reads the default branch of the project, as the editor does.
  const fallback = useApplicationsRead(branch ? undefined : projectId || undefined);
  const named = branch ?? fallback.data?.branch ?? undefined;
  const read = useListProjectExtensions(
    projectId,
    { branch: named ?? "" },
    { query: { enabled: named !== undefined, retry: false } },
  );
  return read.data?.extensions ?? [];
}

/** The tables the extensions of a branch of a project brought, by table name: the extension id. */
export function useExtensionTables(projectId: string, branch: string | null | undefined) {
  return new Map(
    useBranchExtensions(projectId, branch).flatMap((extension) =>
      extension.tables.map((table) => [table, extension.id] as const),
    ),
  );
}

/** A route as a key, the same whether its path says `:id` (the code) or `{id}` (OpenAPI). */
export const routeKey = (method: string, path: string) =>
  `${method.toUpperCase()} ${path.replace(/\{([^}]+)\}/g, ":$1")}`;

/**
 * The routes the extensions of a branch brought, by `routeKey`: the extension id. A route the
 * person moved (an override of its path) is found at the path it has now.
 */
export function useExtensionRoutes(projectId: string, branch: string | null | undefined) {
  return new Map(
    useBranchExtensions(projectId, branch).flatMap((extension) =>
      extension.routes.map((route) => {
        const moved = extension.overrides[`${route.method} ${route.path}`]?.path;
        return [routeKey(route.method, moved ?? route.path), extension.id] as const;
      }),
    ),
  );
}
