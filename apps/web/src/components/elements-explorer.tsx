import { useTranslation } from "react-i18next";

import type { ElementIndex } from "#src/api/generated/api.schemas";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";

type Element = ElementIndex["elements"][number];

const ORDER = ["workflow", "function", "event", "table"] as const;

/** What a row says: the name the code gives, else its identifier, else its file. */
const nameOf = (element: Element) =>
  ("name" in element && element.name) ||
  ("slug" in element && element.slug) ||
  element.path.slice(element.path.lastIndexOf("/") + 1);

/**
 * A second explorer under the files (#495): the workflows, functions, events and tables of the
 * branch, drafts included, grouped by kind. Each row opens the file that declares it. Its height
 * is the one the viewer drags (`resize`), kept by the browser for the visit.
 */
export function ElementsExplorer({
  projectId,
  branch,
  selected,
  onOpen,
}: {
  projectId: string;
  branch: string;
  /** The file open. */
  selected: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("editor");
  const index = useIndexWithDrafts(projectId, branch);
  const elements = index.data?.elements;
  return (
    <details open className="group/elements border-t">
      <summary className="cursor-pointer list-none px-3 py-1.5 text-xs font-medium text-muted-foreground uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {t("elements.title")}
      </summary>
      <div className="h-48 max-h-[60vh] min-h-16 resize-y overflow-auto px-1 pb-2">
        {elements === undefined ? (
          <p className="px-2 text-xs text-muted-foreground">{t("elements.reading")}</p>
        ) : elements.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">{t("elements.none")}</p>
        ) : (
          ORDER.map((kind) => {
            const ofKind = elements
              .filter((element) => element.kind === kind)
              .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
            return (
              ofKind.length > 0 && (
                <section key={kind} aria-label={t(`elements.kinds.${kind}`)}>
                  <h3 className="px-2 pt-1.5 text-[0.7rem] text-muted-foreground">
                    {t(`elements.kinds.${kind}`)}
                  </h3>
                  <ul>
                    {ofKind.map((element) => (
                      <li key={`${element.path}:${element.at.from}`}>
                        <button
                          type="button"
                          title={element.path}
                          aria-current={element.path === selected || undefined}
                          onClick={() => onOpen(element.path)}
                          className="w-full truncate rounded-md px-2 py-1 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent"
                        >
                          {nameOf(element)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            );
          })
        )}
      </div>
    </details>
  );
}
