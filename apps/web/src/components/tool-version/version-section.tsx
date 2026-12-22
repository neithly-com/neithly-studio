import type { ToolVersion } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";

import { guideLink } from "#src/components/guide/guide";
import { LoadError } from "#src/components/load-state";
import { Markdown } from "#src/components/markdown";
import { Section, Setting } from "#src/components/settings-rows";
import { Time } from "#src/components/time";
import { UpdateSection } from "#src/components/tool-version/update-section";
import { useToolVersion } from "#src/components/tool-version/use-tool-version";
import { sentenceLink, textLink } from "#src/components/ui/text-link";

/** The commands of the installation guide (« Update »), for the image of the channel. */
function commands(image: string) {
  return [
    "```bash",
    // An install made before the rename keeps its container, under the old name.
    "tool=$(docker ps -a --format '{{.Names}}' | grep -xE 'neithly-studio|nocode' | head -n 1)",
    'docker exec -u postgres "$tool" pg_dump -Fc neithly_studio > before.dump',
    `docker pull ${image}`,
    'docker rm -f "$tool"',
    "```",
  ].join("\n");
}

/**
 * The version of the tool, in the settings (ADR 0040): what runs, the branch it follows, and the
 * newer version with what it brings and how to install it. Read from the API, not from this
 * browser: the section says so.
 */
export function VersionSection() {
  const { t } = useTranslation("settings");
  const query = useToolVersion();
  const { data } = query;
  return (
    <div id="version" className="scroll-mt-4">
      <Section title={t("version.title")}>
        {data ? (
          <VersionRows version={data} />
        ) : query.isError ? (
          <div className="p-4">
            <LoadError onRetry={() => query.refetch()}>{t("version.loadError")}</LoadError>
          </div>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">{t("version.loading")}</p>
        )}
      </Section>
    </div>
  );
}

function VersionRows({ version }: { version: ToolVersion }) {
  const { t } = useTranslation("settings");
  const { latest } = version;
  return (
    <>
      <Setting
        label={t("version.running")}
        hint={
          version.version === null
            ? t("version.source")
            : t("version.follows", { channel: version.channel })
        }
      >
        <code className="font-mono text-sm">{version.version ?? t("version.unknown")}</code>
      </Setting>
      <Setting label={t("version.newer")} hint={<CheckHint version={version} />}>
        {version.check === "available" && latest ? (
          <a href={latest.url} target="_blank" rel="noreferrer" className={textLink}>
            <code className="font-mono text-sm">{latest.version}</code>
            <ExternalLink aria-hidden className="ml-1 inline size-3.5" />
          </a>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )}
      </Setting>
      <UpdateSection version={version} />
      {version.check === "available" && latest && (
        <div className="flex flex-col gap-4 px-4 py-3">
          <Changes latest={latest} />
          {version.image && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t("version.howTo")}</h3>
              <Markdown source={commands(version.image)} level={4} />
              <p className="text-sm text-muted-foreground">
                <Trans
                  t={t}
                  i18nKey="version.thenRun"
                  components={{
                    guide: <Link {...guideLink("updates", "update")} className={sentenceLink} />,
                    code: <code className="font-mono" />,
                  }}
                />
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** What the check said, under « Newer version ». */
function CheckHint({ version }: { version: ToolVersion }) {
  const { t } = useTranslation("settings");
  const when = <Time value={version.checkedAt} />;
  switch (version.check) {
    case "off":
      return t("version.checks.off");
    case "source":
      return t("version.checks.source");
    case "unreachable":
      return <Trans t={t} i18nKey="version.checks.unreachable" components={{ when }} />;
    case "current":
      return <Trans t={t} i18nKey="version.checks.current" components={{ when }} />;
    case "available":
      return version.latest?.publishedAt ? (
        <Trans
          t={t}
          i18nKey="version.checks.available"
          components={{ when: <Time value={version.latest.publishedAt} /> }}
        />
      ) : (
        t("version.checks.availableUndated")
      );
  }
}

/** What the newer version brings: the notes of a release, or the commits of a branch. */
function Changes({ latest }: { latest: NonNullable<ToolVersion["latest"]> }) {
  const { t } = useTranslation("settings");
  if (latest.notes) {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t("version.notes")}</h3>
        <Markdown source={latest.notes} level={4} />
      </div>
    );
  }
  if (latest.commits.length === 0) return null;
  const more = (latest.ahead ?? latest.commits.length) - latest.commits.length;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">
        {t("version.commits", { count: latest.ahead ?? latest.commits.length })}
      </h3>
      <ul className="flex flex-col gap-1 text-sm">
        {latest.commits.map((commit) => (
          <li key={commit.commit} className="flex gap-2">
            <code className="shrink-0 font-mono text-muted-foreground">{commit.commit}</code>
            <span className="min-w-0 wrap-anywhere">{commit.subject}</span>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <p className="text-sm text-muted-foreground">{t("version.moreCommits", { count: more })}</p>
      )}
    </div>
  );
}
