import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ReadPackage200 } from "#src/api/generated/api.schemas";
import { DependencyList, type DependencyRow } from "#src/components/dependency-list";
import type { InstalledTarget } from "#src/components/packages/use-installed";
import { Button } from "#src/components/ui/button";

/**
 * The dependencies of a package, as lists the person can follow: what npm brings with it, what
 * the project must provide itself (peers, the optional ones apart), each name opening the page of
 * that package, and a button to add a peer the project lacks.
 */
export function PackageDependencies({
  details,
  installed,
  blocked,
  busy,
  onOpen,
  onAdd,
}: {
  details: ReadPackage200;
  installed: InstalledTarget[];
  /** Why nothing can be added, if nothing can. */
  blocked: string | undefined;
  busy: boolean;
  onOpen: (name: string) => void;
  onAdd: (name: string) => void;
}) {
  const { t } = useTranslation("packages");
  const here = new Map(
    installed.flatMap((entry) => entry.dependencies).map((each) => [each.name, each.version]),
  );
  const optional = new Set(details.optionalPeers);
  const row = (name: string, requested: string, peer: boolean): DependencyRow => {
    const there = here.get(name);
    const lacking = peer && there === undefined;
    return {
      name,
      requested,
      ...(there === undefined ? {} : { installed: there }),
      ...(peer
        ? {
            state:
              there !== undefined
                ? { tone: "ok" as const, text: t("page.deps.present") }
                : optional.has(name)
                  ? { tone: "muted" as const, text: t("page.deps.optional") }
                  : { tone: "warning" as const, text: t("page.deps.missing") },
          }
        : {}),
      ...(lacking
        ? {
            action: (
              <Button
                size="xs"
                variant="outline"
                disabled={blocked !== undefined || busy}
                onClick={() => onAdd(name)}
              >
                <Plus aria-hidden /> {t("page.deps.add")}
              </Button>
            ),
          }
        : {}),
      onOpen: () => onOpen(name),
    };
  };
  const brought = Object.entries(details.dependencies).map(([name, range]) =>
    row(name, range, false),
  );
  const peers = Object.entries(details.peerDependencies);
  const needed = peers
    .filter(([name]) => !optional.has(name))
    .map(([name, r]) => row(name, r, true));
  const maybe = peers.filter(([name]) => optional.has(name)).map(([name, r]) => row(name, r, true));
  return (
    <div className="flex flex-col gap-6">
      {brought.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t("page.dependenciesHeading")}</h3>
          <p className="text-xs text-muted-foreground">{t("page.deps.broughtNote")}</p>
          <DependencyList rows={brought} label={t("page.dependenciesHeading")} />
        </section>
      )}
      {needed.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t("page.peerHeading")}</h3>
          <p className="text-xs text-muted-foreground">{t("page.deps.peerNote")}</p>
          <DependencyList rows={needed} label={t("page.peerHeading")} />
        </section>
      )}
      {maybe.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t("page.deps.optionalHeading")}</h3>
          <p className="text-xs text-muted-foreground">{t("page.deps.optionalNote")}</p>
          <DependencyList rows={maybe} label={t("page.deps.optionalHeading")} />
        </section>
      )}
    </div>
  );
}
