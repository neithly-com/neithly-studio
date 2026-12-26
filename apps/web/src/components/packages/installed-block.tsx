import { useState } from "react";
import { useTranslation } from "react-i18next";

import { BottomBlock } from "#src/components/bottom-block";
import { FoldHeading } from "#src/components/fold-heading";
import { PackageLogo } from "#src/components/packages/package-logo";
import type { PackageChoice } from "#src/components/packages/packages-panel";
import type { InstalledDependency } from "#src/components/packages/use-installed";
import { useInstalled } from "#src/components/packages/use-installed";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

const row =
  "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-accent";

function OriginText({ dependency }: { dependency: InstalledDependency }) {
  const { t } = useTranslation("packages");
  const { origin } = dependency;
  const key = (():
    | "workspace"
    | "unknown"
    | "lockedManifest"
    | "lockedCatalog"
    | "askedManifest"
    | "askedCatalog" => {
    if (origin.kind === "workspace" || origin.kind === "unknown") return origin.kind;
    if (origin.kind === "catalog") return origin.locked ? "lockedCatalog" : "askedCatalog";
    return origin.locked ? "lockedManifest" : "askedManifest";
  })();
  return t(`installed.origin.${key}`, { range: origin.range, file: origin.file });
}

/**
 * The packages the branch installs, in the block under the explorer where the elements are on the
 * Files side: the same block, folded and sized the same way. Each version is the one a range
 * stands on, `catalog:` and `workspace:` read through; its tooltip says where it is declared.
 */
export function InstalledBlock({
  projectId,
  branch,
  chosen,
  onChoose,
}: {
  projectId: string;
  branch: string;
  chosen: PackageChoice | undefined;
  onChoose: (choice: PackageChoice) => void;
}) {
  const { t } = useTranslation("packages");
  const installed = useInstalled(projectId, branch);
  // The groups folded, by target: kept while the panel is open, not in the preferences (yet).
  const [folded, setFolded] = useState<string[]>([]);
  const targets = installed.targets.filter((entry) => entry.dependencies.length > 0);
  return (
    <BottomBlock title={t("installed.heading")}>
      {installed.loading ? (
        <p className="px-2 text-xs text-muted-foreground">{t("installed.reading")}</p>
      ) : targets.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">{t("installed.none")}</p>
      ) : (
        targets.map((entry) => (
          <section
            key={entry.target}
            aria-label={entry.target === "." ? t("installed.root") : entry.target}
          >
            <FoldHeading
              folded={folded.includes(entry.target)}
              onToggle={() =>
                setFolded((now) =>
                  now.includes(entry.target)
                    ? now.filter((other) => other !== entry.target)
                    : [...now, entry.target],
                )
              }
            >
              {entry.target === "." ? t("installed.root") : entry.target}
            </FoldHeading>
            <ul hidden={folded.includes(entry.target)}>
              {entry.dependencies.map((dependency) => {
                // What a click opens: the real name for an alias, the source for what is not from
                // the registry. Two rows may share a registry name (a package and an alias to it).
                const own: PackageChoice = dependency.source
                  ? { name: dependency.name, source: dependency.source }
                  : dependency.registryName
                    ? { name: dependency.registryName, installedAs: dependency.name }
                    : { name: dependency.name };
                return (
                  <li key={dependency.name}>
                    <button
                      type="button"
                      aria-pressed={
                        chosen?.name === own.name && chosen.installedAs === own.installedAs
                      }
                      className={cn(row)}
                      onClick={() => onChoose(own)}
                    >
                      <PackageLogo
                        projectId={projectId}
                        name={
                          dependency.source
                            ? undefined
                            : (dependency.registryName ?? dependency.name)
                        }
                        className="size-4"
                      />
                      <span className="min-w-0 flex-1 truncate">{dependency.name}</span>
                      {dependency.dev && (
                        <span className="rounded bg-muted px-1 text-xs text-muted-foreground">
                          {t("installed.dev")}
                        </span>
                      )}
                      <Tooltip content={<OriginText dependency={dependency} />}>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {dependency.version}
                        </span>
                      </Tooltip>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </BottomBlock>
  );
}
