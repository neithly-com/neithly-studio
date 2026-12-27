import type { TFunction } from "i18next";
import { Link2, Pencil, Trash2 } from "lucide-react";

import type { DraftsDraftsItemKind } from "#src/api/generated/api.schemas";
import type { DeletionPlan } from "#src/components/deletion-plan";
import { type FoldGroup, type FoldItem } from "#src/components/fold-list";
import { fileName } from "#src/lib/editor/files";

/** The lines of a file shown before « and N more »: the first ones say enough. */
const SHOWN_LINES = 3;

/**
 * What a deletion does, by kind, as the groups of its dialog: the files that go (with those the
 * plan deletes with them, and the table the next migration drops), the files that still name
 * them, and those it only takes lines out of.
 */
export function deletionGroups({
  t,
  folder,
  path,
  files,
  drafts,
  plan,
  onShow,
}: {
  t: TFunction<"editor">;
  folder: boolean;
  path: string;
  files: readonly string[];
  drafts: ReadonlyMap<string, { kind: DraftsDraftsItemKind }>;
  plan: DeletionPlan;
  onShow: (path: string, line: number) => void;
}): FoldGroup[] {
  const gone: FoldItem[] = [
    ...files.map((file) => ({
      key: file,
      name: folder ? file.slice(path.length + 1) : fileName(file),
      code: true,
      tag: drafts.has(file) ? t("deletion.uncommitted") : undefined,
      alert: drafts.has(file),
    })),
    ...plan.deletes.map((deleted) => ({
      key: `with:${deleted.path}`,
      name: deleted.path,
      code: true,
      note: deleted.undone.join(", "),
    })),
    ...(plan.dropsTable
      ? [
          {
            key: "table",
            name: t("deletion.dropsName"),
            note: t(folder ? "deletion.dropsTables" : "deletion.dropsTable"),
          },
        ]
      : []),
  ];
  return [
    { id: "gone", label: t("deletion.groupGone"), icon: Trash2, color: "red", items: gone },
    {
      id: "named",
      label: t("deletion.groupNamed"),
      icon: Link2,
      color: "amber",
      items: plan.mentions.map((mention) => ({
        key: mention.path,
        name: mention.path,
        code: true,
        // Each line opens the file there: the first ones say enough.
        note: (
          <span className="flex flex-col gap-0.5">
            {mention.lines.slice(0, SHOWN_LINES).map((line) => (
              <button
                key={line.line}
                type="button"
                onClick={() => onShow(mention.path, line.line)}
                className="flex min-w-0 gap-2 rounded-sm text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="shrink-0">{t("deletion.line", { line: line.line })}</span>{" "}
                <span className="truncate font-mono">{line.text}</span>
              </button>
            ))}
            {mention.lines.length > SHOWN_LINES && (
              <span>{t("deletion.moreLines", { count: mention.lines.length - SHOWN_LINES })}</span>
            )}
          </span>
        ),
      })),
    },
    {
      id: "rewritten",
      label: t("deletion.groupRewritten"),
      icon: Pencil,
      color: "slate",
      folded: true,
      items: plan.rewrites.map((rewrite) => ({
        key: rewrite.path,
        name: rewrite.path,
        code: true,
        note: rewrite.undone.join(", "),
      })),
    },
  ];
}
