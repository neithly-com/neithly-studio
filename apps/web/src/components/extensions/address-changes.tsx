import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { Consequence } from "#src/components/confirmation";

/**
 * The extensions of the project whose routes answer at another address once the update has rewritten
 * the runtime (the prefix of the project is then applied to all of them): each with its address
 * before and after, so the applications that call them are changed too. Nothing when none moves.
 */
export function AddressChanges({
  changes,
  prefix,
  cause = "update",
}: {
  changes: ExtensionPreview["addressChanges"];
  prefix: string | null;
  /** What rewrites the runtime: the sentences say it, the table does not change. */
  cause?: "update" | "remove" | "routes" | "settings";
}) {
  const { t } = useTranslation("extensions");
  if (changes.length === 0) return null;
  return (
    <Consequence
      tone="warning"
      alert
      title={t("add.addressChanges.title", { count: changes.length })}
    >
      <div className="flex flex-col gap-2">
        <p>{t(`add.addressChanges.why_${cause}`, { prefix: prefix ?? "" })}</p>
        <table className="w-full overflow-hidden rounded-lg border text-xs">
          <thead>
            <tr className="border-b text-muted-foreground uppercase">
              <th scope="col" className="px-3 py-1.5 text-left font-medium">
                <span className="sr-only">{t("add.addressChanges.extension")}</span>
              </th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">
                {t("add.addressChanges.before")}
              </th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">
                {t("add.addressChanges.after")}
              </th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.extension} className="border-b last:border-b-0">
                <th scope="row" className="px-3 py-1.5 text-left text-sm font-normal">
                  <span className="font-medium">{change.extension}</span>
                  <span className="text-muted-foreground">
                    {" · "}
                    {t("add.addressChanges.routes", { count: change.routes })}
                  </span>
                </th>
                <td className="px-3 py-1.5 text-right font-mono text-muted-foreground">
                  {change.before}
                </td>
                <td className="px-3 py-1.5 text-right font-mono">
                  <span aria-hidden className="mr-2 text-muted-foreground">
                    →
                  </span>
                  {change.after}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-muted-foreground">{t(`add.addressChanges.stay_${cause}`)}</p>
      </div>
    </Consequence>
  );
}
