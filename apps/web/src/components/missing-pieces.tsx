import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";

import { addPiece, getListDraftsQueryKey } from "#src/api/generated/api";
import { readShown } from "#src/components/new-element";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { i18n } from "#src/i18n/i18n";
import { answeredProblem, answeredSaid } from "#src/lib/api-error";

// The database and the engine come with the first element that needs one (ADR 0025): the dialog
// says it adds them, and adds them as drafts before it writes its own files over them.

/** What a new element cannot do without: a table its database, the others the engine. */
export type Need = "database" | "engine";

const DATABASE = "packages/db/package.json";
const ENGINE = "packages/workflow/package.json";

/** Why a piece was not added: a file changed by hand is named, an engine with no API said. */
export function pieceRefusal(error: unknown, piece?: "users") {
  const problem = answeredProblem(error);
  const said = answeredSaid(error);
  // The one thing this route finds invalid: the engine with no API to run in.
  if (problem === "invalid") return i18n.t("creating:pieces.noApi");
  return problem === "file_exists" && said !== undefined
    ? i18n.t(piece === "users" ? "creating:pieces.usersChanged" : "creating:pieces.changed", {
        file: said,
      })
    : repositoryRefusal(error);
}

/**
 * The note of what creating also adds, and the gesture that adds it. A branch that cannot be read
 * says nothing and adds nothing: the dialog says why it cannot create.
 */
export function useMissingPieces(
  projectId: string,
  branch: string,
  need: Need,
  {
    enabled,
    api = false,
  }: {
    enabled: boolean;
    /** The element brings its API too: the note says it with the rest. */
    api?: boolean;
  },
) {
  const { t } = useTranslation("creating");
  const queryClient = useQueryClient();
  const query = {
    // Under the key of the modules the dialogs read: a creation reads it again.
    queryKey: ["new-workflow-module", projectId, branch, "pieces", need],
    // What is missing; null when the branch has it.
    queryFn: async () => {
      const has = async (path: string) => (await readShown(projectId, branch, path)) !== null;
      if (need === "database") return (await has(DATABASE)) ? null : ("database" as const);
      if (await has(ENGINE)) return null;
      return (await has(DATABASE)) ? ("engine" as const) : ("both" as const);
    },
  };
  const { data: missing, isPending } = useQuery({ ...query, enabled });

  const add = async () => {
    if (!(await queryClient.fetchQuery(query))) return;
    await addPiece(projectId, { branch, piece: need });
    await queryClient.invalidateQueries({
      queryKey: getListDraftsQueryKey(projectId, { branch }),
    });
    await queryClient.invalidateQueries({ queryKey: ["new-workflow-module"] });
  };

  const note =
    missing || api ? (
      <div role="note" className="flex items-start gap-2 rounded-lg border p-3 text-sm">
        <Database aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0">
          <Trans
            t={t}
            i18nKey={api ? `pieces.withApi.${missing ?? "none"}` : `pieces.${missing!}`}
            components={{ code: <code className="font-mono" /> }}
          />
        </p>
      </div>
    ) : null;

  return { missing: missing ?? undefined, isPending: enabled && isPending, note, add };
}
