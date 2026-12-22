import {
  NEW_ROUTE_ACCESSES,
  servesCaller,
  userGuardPathOf,
  workflowsModulePathOf,
} from "@repo/element-index";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import { addPiece, getListDraftsQueryKey, useListProjectExtensions } from "#src/api/generated/api";
import { pieceRefusal } from "#src/components/missing-pieces";
import { readShown } from "#src/components/new-element";
import { buttonVariants } from "#src/components/ui/button";
import { extensionsLink } from "#src/lib/links";

// The signed-in user of a route (ADR 0069), in the two places that choose who may call one: the
// window of a new workflow and the settings of one. The first route that asks for a user brings
// what the project lacks for it (its table, the roles, the guard), as drafts.

/**
 * The accesses a route of an application can have: a signed-in user is offered where the code of
 * the tool gives a workflow its caller, which a project made before it lacks until its update, or
 * where the engine comes with the workflow, as the tool has it today.
 */
export function useRouteAccesses({
  projectId,
  branch,
  folder,
  enabled,
  bringsEngine = false,
}: {
  projectId: string;
  branch: string;
  folder: string;
  enabled: boolean;
  bringsEngine?: boolean;
}) {
  const path = workflowsModulePathOf(folder);
  const serves = useQuery({
    queryKey: ["new-workflow", "caller", projectId, branch, path],
    queryFn: () =>
      readShown(projectId, branch, path).then(
        (shown) => shown !== null && servesCaller(shown.text),
        () => false,
      ),
    enabled,
    staleTime: 30_000,
  });
  return NEW_ROUTE_ACCESSES.filter(
    (access) => access !== "user" || bringsEngine || serves.data === true,
  );
}

/** Adds what a signed-in user needs to the branch, where it lacks it; why it cannot, or nothing. */
export async function addSignedInUsers(
  { projectId, branch, folder }: { projectId: string; branch: string; folder: string },
  queryClient: QueryClient,
): Promise<string | undefined> {
  if ((await readShown(projectId, branch, userGuardPathOf(folder))) !== null) return undefined;
  try {
    await addPiece(projectId, { branch, piece: "users" });
  } catch (error) {
    return pieceRefusal(error, "users");
  }
  await queryClient.invalidateQueries({ queryKey: getListDraftsQueryKey(projectId, { branch }) });
  return undefined;
}

/**
 * Said under the access of a route no one can call yet: no extension of its application signs people
 * in. Nothing while the extensions are read, or when they cannot be.
 */
export function NoSignInNotice({
  project,
  branch,
  folder,
}: {
  project: { id: string; slug: string };
  branch: string;
  folder: string;
}) {
  const { t } = useTranslation("creating");
  const read = useListProjectExtensions(project.id, { branch }, { query: { retry: false } });
  const app = /^apps\/([^/]+)\//.exec(`${folder}/`)?.[1];
  const signsIn = read.data?.extensions.some(
    (extension) =>
      app !== undefined &&
      extension.apps.includes(app) &&
      extension.providers.some((provider) => provider.kind === "auth"),
  );
  if (signsIn !== false) return null;
  return (
    <div
      role="note"
      className="flex items-center gap-2 rounded-lg border border-status-waiting/30 bg-status-waiting/10 py-1.5 pr-1.5 pl-3 text-sm"
    >
      <TriangleAlert aria-hidden className="size-4 shrink-0 text-status-waiting" />
      <p className="min-w-0 flex-1">{t("workflow.noSignIn")}</p>
      <Link
        {...extensionsLink({ project: project.slug, view: "discover", q: "auth" })}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        <Plus aria-hidden /> {t("workflow.addSignIn")}
      </Link>
    </div>
  );
}
