import { goneLabel } from "@repo/extensions/gone-names";
import { KeyRound, Route, SlidersHorizontal, Table2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { Consequence } from "#src/components/confirmation";
import { ReleaseNotes } from "#src/components/extensions/updates/release-notes";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { InlineCode } from "#src/components/ui/inline-code";
import { textLink } from "#src/components/ui/text-link";

type Update = ExtensionPreview["updates"][number];

const ICONS = {
  table: Table2,
  column: Table2,
  variable: KeyRound,
  setting: SlidersHorizontal,
  route: Route,
};

/**
 * The step of an update that loses names of the project (#1970), in two blocks: what the tool finds
 * missing, then what the author says of it. The tool renames nothing: the person does.
 */
export function GoneNamesStep({ updates }: { updates: readonly Update[] }) {
  const { t } = useTranslation("extensions");
  return (
    <div className="flex flex-col gap-6">
      {updates.map((update) => (
        <div key={update.key} className="flex flex-col gap-5">
          {updates.length > 1 && (
            <p className="text-sm font-medium">
              {t("add.updateTitle", { name: update.name, from: update.from, to: update.to })}
            </p>
          )}
          <Found update={update} />
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{t("updates.notes")}</h3>
            {update.notes.length > 0 && (
              <ReleaseNotes notes={update.notes} repository={update.repository} />
            )}
            <Silent update={update} />
          </section>
        </div>
      ))}
    </div>
  );
}

function Found({ update: { to, gone } }: { update: Update }) {
  const { t } = useTranslation("extensions");
  return (
    <GoneNames
      title={t("updates.found")}
      gone={gone}
      labels={{ name: t("updates.gone", { version: to }), lost: t("updates.lost") }}
      hint={[
        ...(gone.some(({ kind }) => kind !== "route") ? [t("updates.rename")] : []),
        ...(gone.some(({ kind }) => kind === "route") ? [t("updates.moved")] : []),
      ]}
    />
  );
}

/** Whether names go with the settings, not with a version (#2021): said beside the settings. */
export const isSettingsLoss = ({ from, to }: Update) => from === to;

/** What other settings of the same version take out of the project (#2021), said as they change. */
export function SettingsLoss({ updates }: { updates: readonly Update[] | undefined }) {
  const { t } = useTranslation("extensions");
  const gone = (updates ?? []).filter(isSettingsLoss).flatMap((update) => update.gone);
  if (gone.length === 0) return null;
  return (
    <GoneNames
      title={t("updates.settings.title")}
      gone={gone}
      labels={{ name: t("updates.settings.gone"), lost: t("updates.settings.lost") }}
      hint={[t("updates.settings.keep")]}
    />
  );
}

/** Names of the project that go, each with what is lost with it. */
function GoneNames({
  title,
  gone,
  labels,
  hint,
}: {
  title: string;
  gone: Update["gone"];
  labels: { name: string; lost: string };
  /** What to do of them, a sentence or two each. */
  hint: readonly string[];
}) {
  const { t } = useTranslation("extensions");
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <TableFrame
        label={title}
        // The section already bears the title as a region: the stop of the frame is named by the column.
        regionLabel={labels.name}
        room="content"
        firstWidth="16rem"
      >
        <thead>
          <tr>
            <HeadCell frozen>{labels.name}</HeadCell>
            <HeadCell width="16rem">{labels.lost}</HeadCell>
          </tr>
        </thead>
        <tbody>
          {gone.map((each) => {
            const Icon = ICONS[each.kind];
            return (
              <tr key={`${each.kind} ${goneLabel(each)}`} className="align-top">
                <RowHead>
                  <span className="flex items-start gap-2">
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-status-waiting" />
                    <span className="wrap-anywhere">
                      {t(`updates.kind.${each.kind}`)} <InlineCode>{goneLabel(each)}</InlineCode>
                    </span>
                  </span>
                </RowHead>
                <Cell className="text-destructive">{t(`updates.loss.${each.kind}`)}</Cell>
              </tr>
            );
          })}
        </tbody>
      </TableFrame>
      {hint.map((each) => (
        <p key={each} className="text-xs text-muted-foreground">
          {each}
        </p>
      ))}
    </section>
  );
}

/** The versions with no note, as long as a name that goes is not explained by another. */
function Silent({ update: { gone, notes, silent, repository } }: { update: Update }) {
  const { t, i18n } = useTranslation("extensions");
  const explained = new Set(notes.flatMap(({ names }) => names));
  if (silent.length === 0 || gone.every((each) => explained.has(goneLabel(each)))) return null;
  return (
    <Consequence tone="warning">
      <>
        {t("updates.silent", {
          count: silent.length,
          versions: new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(silent),
        })}{" "}
        <a
          href={`https://github.com/${repository}/issues`}
          target="_blank"
          rel="noreferrer noopener"
          className={textLink}
        >
          {t("updates.report")}
        </a>
      </>
    </Consequence>
  );
}
