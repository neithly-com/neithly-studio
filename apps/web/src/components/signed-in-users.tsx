import {
  cleanRole,
  NEW_ROUTE_ACCESSES,
  PERMISSIONS_PATH,
  ROLES_PATH,
  rolesOf,
  rolesOfRules,
  sameRole,
  servesCaller,
  userGuardPathOf,
  withRoles,
  withRulesRoles,
  workflowsModulePathOf,
  type WrittenFile,
} from "@repo/element-index";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, TriangleAlert } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { addPiece, getListDraftsQueryKey, useListProjectExtensions } from "#src/api/generated/api";
import { pieceRefusal } from "#src/components/missing-pieces";
import { readShown, settledFile, type Shown } from "#src/components/new-element";
import { buttonVariants } from "#src/components/ui/button";
import { Field, FieldError, FieldLabel } from "#src/components/ui/field";
import { MultiCombobox } from "#src/components/ui/multi-combobox";
import { i18n } from "#src/i18n/i18n";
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

/** The access and, beside it, the roles of a signed-in user; one under the other on a phone. */
export const ACCESS_AND_ROLES = "grid items-start gap-3 sm:grid-cols-[13rem_minmax(0,1fr)]";

const rolesKey = (projectId: string, branch: string) => ["project-roles", projectId, branch];

/**
 * The file of the roles to save with the route that names `roles`, when the project lacks one of
 * them; or why it cannot be written.
 */
export async function missingRoles(
  { projectId, branch }: { projectId: string; branch: string },
  roles: readonly string[],
): Promise<{ failure: string } | { files: WrittenFile[]; read: [string, Shown][] }> {
  if (roles.length === 0) return { files: [], read: [] };
  // With the Permissions extension the roles are those of its rules file (ADR 0092): the same
  // field, another source, and a role typed there is added to that file.
  const rules = await settledFile(projectId, branch, PERMISSIONS_PATH);
  // A failed read is not "no file": the roles would be written where the core does not look.
  if ("failure" in rules) return rules;
  if (rules.shown) {
    const added = withRulesRoles(rules.shown.text, roles);
    if ("refused" in added) return { failure: added.refused };
    if (added.text === rules.shown.text) return { files: [], read: [] };
    return {
      files: [{ path: PERMISSIONS_PATH, text: added.text, added: false }],
      read: [[PERMISSIONS_PATH, rules.shown]],
    };
  }
  const settled = await settledFile(projectId, branch, ROLES_PATH);
  if ("failure" in settled) return settled;
  if (!settled.shown) return { failure: i18n.t("creating:gone", { path: ROLES_PATH }) };
  const written = withRoles(settled.shown.text, roles);
  if ("refused" in written) return { failure: written.refused };
  if (written.text === settled.shown.text) return { files: [], read: [] };
  return {
    files: [{ path: ROLES_PATH, text: written.text, added: false }],
    read: [[ROLES_PATH, settled.shown]],
  };
}

/** Reads the roles of the project again, once one was made. */
export const refreshRoles = (queryClient: QueryClient, projectId: string, branch: string) =>
  queryClient.invalidateQueries({ queryKey: rolesKey(projectId, branch) });

/**
 * The roles a route accepts, among those of the project; every signed-in user without one. Typing a
 * name the project does not have offers to make it: it is saved with the route.
 */
export function RolesField({
  projectId,
  branch,
  value,
  disabled,
  onChange,
}: {
  projectId: string;
  branch: string;
  value: readonly string[];
  disabled?: boolean;
  onChange: (roles: string[]) => void;
}) {
  const { t } = useTranslation("creating");
  const id = useId();
  const read = useQuery({
    queryKey: rolesKey(projectId, branch),
    // No file yet: the first route that asks for a user brings it.
    queryFn: async () => {
      // The rules file of Permissions first, when the project has it; else the list of the code.
      const rules = await readShown(projectId, branch, PERMISSIONS_PATH);
      if (rules !== null) {
        const named = rolesOfRules(rules.text);
        // A rules file that cannot be read offers none, and the field says so (the query fails).
        if (!named) throw new Error(`${PERMISSIONS_PATH} cannot be read`);
        return named;
      }
      const shown = await readShown(projectId, branch, ROLES_PATH);
      return shown === null ? [] : (rolesOf(shown.text) ?? []);
    },
  });
  const roles = [...new Set([...(read.data ?? []), ...value])];
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t("workflow.roles")}</FieldLabel>
      <MultiCombobox
        id={id}
        options={roles.map((role) => ({ value: role }))}
        value={value}
        disabled={disabled}
        placeholder={t("workflow.allRoles")}
        onValueChange={onChange}
        onCreate={{
          word: (typed) => t("workflow.createRole", { role: cleanRole(typed) }),
          make: (typed) => {
            const role = cleanRole(typed);
            const known = roles.find((one) => sameRole(one, role)) ?? role;
            if (!value.includes(known)) onChange([...value, known]);
          },
        }}
      />
      {read.isError && !read.data && (
        <FieldError errors={[{ message: t("workflow.rolesFailed") }]} />
      )}
    </Field>
  );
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
