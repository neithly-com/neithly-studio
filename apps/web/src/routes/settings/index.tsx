import { createFileRoute } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";

import { DesktopDownload } from "#src/components/desktop-download";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { Section, Setting } from "#src/components/settings-rows";
import { VersionSection } from "#src/components/tool-version/version-section";
import { Button } from "#src/components/ui/button";
import { Segmented } from "#src/components/ui/segmented";
import { Select } from "#src/components/ui/select";
import { Switch } from "#src/components/ui/switch";
import { type Language, LANGUAGE_CODES, LANGUAGES } from "#src/i18n/languages";
import {
  type Preferences,
  resetPreferences,
  setPreferences,
  usePreferences,
} from "#src/lib/preferences";
import { describe, useNow } from "#src/lib/time";

/** The view each kind of file opens in, in the editor, until one is chosen there. */
const VIEWS = [
  {
    key: "editorView",
    label: "editor.views.editorView.label",
    hint: "editor.views.editorView.hint",
    choices: [
      ["organigram", "editor.views.editorView.choices.organigram"],
      ["pile", "editor.views.editorView.choices.pile"],
      ["code", "editor.views.editorView.choices.code"],
    ],
  },
  {
    key: "eventView",
    label: "editor.views.eventView.label",
    hint: "editor.views.eventView.hint",
    choices: [
      ["form", "editor.views.eventView.choices.form"],
      ["code", "editor.views.eventView.choices.code"],
    ],
  },
  {
    key: "tableView",
    label: "editor.views.tableView.label",
    hint: "editor.views.tableView.hint",
    choices: [
      ["form", "editor.views.tableView.choices.form"],
      ["code", "editor.views.tableView.choices.code"],
    ],
  },
  {
    key: "csvView",
    label: "editor.views.csvView.label",
    hint: "editor.views.csvView.hint",
    choices: [
      ["table", "editor.views.csvView.choices.table"],
      ["source", "editor.views.csvView.choices.source"],
    ],
  },
  {
    key: "markdownView",
    label: "editor.views.markdownView.label",
    hint: "editor.views.markdownView.hint",
    choices: [
      ["split", "editor.views.markdownView.choices.split"],
      ["source", "editor.views.markdownView.choices.source"],
      ["preview", "editor.views.markdownView.choices.preview"],
    ],
  },
] as const;

/** The options of the code editor that are on or off: their preference and their words. */
const TOGGLES = [
  ["formatOnSave", "formatOnSave"],
  ["codeLint", "lint"],
  ["codeWrap", "wrap"],
] as const;

export const Route = createFileRoute("/settings/")({
  component: SettingsPage,
});

function SettingsPage() {
  const { t } = useTranslation(["settings", "common"]);
  const preferences = usePreferences();
  const set =
    <Key extends keyof Preferences>(key: Key) =>
    (value: Preferences[Key]) =>
      setPreferences({ [key]: value });
  const now = useNow();
  const sample = new Date(now - 3 * 60_000).toISOString();
  const title = t("common:nav.preferences");

  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody width="form" className="gap-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 grow basis-56">
            <PageHeading>{title}</PageHeading>
            <p className="text-sm text-muted-foreground">{t("keptHere")}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => resetPreferences()}>
            <RotateCcw aria-hidden /> {t("resetAll")}
          </Button>
        </div>

        <Section title={t("display.title")}>
          <Setting label={t("display.language")}>
            <Select
              aria-label={t("display.language")}
              value={preferences.language}
              wrapperClassName="w-40 max-sm:w-full"
              onChange={(event) => set("language")(event.target.value as Language)}
            >
              {LANGUAGE_CODES.map((code) => (
                // Each by its own name: who cannot read this page finds theirs.
                <option key={code} value={code} lang={code}>
                  {LANGUAGES[code]}
                </option>
              ))}
            </Select>
          </Setting>
          <Setting label={t("display.theme")}>
            <Segmented
              label={t("display.theme")}
              value={preferences.theme}
              onChange={set("theme")}
              options={[
                { value: "dark", label: t("display.themes.dark") },
                { value: "light", label: t("display.themes.light") },
                { value: "system", label: t("display.themes.system") },
              ]}
            />
          </Setting>
          <Setting label={t("display.density")}>
            <Segmented
              label={t("display.density")}
              value={preferences.density}
              onChange={set("density")}
              options={[
                { value: "compact", label: t("display.densities.compact") },
                { value: "comfort", label: t("display.densities.comfort") },
              ]}
            />
          </Setting>
          <Setting label={t("display.textSize")}>
            <Segmented
              label={t("display.textSize")}
              value={preferences.textSize}
              onChange={set("textSize")}
              options={[
                { value: "small", label: t("display.textSizes.small") },
                { value: "medium", label: t("display.textSizes.medium") },
                { value: "large", label: t("display.textSizes.large") },
              ]}
            />
          </Setting>
        </Section>

        <Section title={t("dates.title")}>
          <Setting
            label={t("dates.format")}
            hint={t("dates.example", { date: describe(sample, preferences, now).shown })}
          >
            <Segmented
              label={t("dates.formatLabel")}
              value={preferences.dates}
              onChange={set("dates")}
              options={[
                { value: "relative", label: t("dates.formats.relative") },
                { value: "absolute", label: t("dates.formats.absolute") },
              ]}
            />
          </Setting>
          <Setting
            label={t("dates.timeZone")}
            hint={
              <>
                {/* A finger has no tooltip: what shows the exact value then. */}
                <span className="[@media(hover:none)]:hidden">{t("dates.exactOnHover")}</span>
                <span className="[@media(hover:hover)]:hidden">{t("dates.exactWithAbsolute")}</span>
              </>
            }
          >
            <Segmented
              label={t("dates.timeZoneLabel")}
              value={preferences.timeZone}
              onChange={set("timeZone")}
              options={[
                { value: "local", label: t("dates.timeZones.local") },
                { value: "utc", label: t("dates.timeZones.utc") },
              ]}
            />
          </Setting>
        </Section>

        <Section title={t("lists.title")}>
          <Setting label={t("lists.live")} hint={t("lists.liveHint")}>
            <Segmented
              label={t("lists.liveLabel")}
              value={preferences.live}
              onChange={set("live")}
              options={([0, 2, 5, 10, 30] as const).map((seconds) => ({
                value: seconds,
                label: seconds === 0 ? t("lists.liveOff") : t("lists.liveSeconds", { seconds }),
              }))}
            />
          </Setting>
          <Setting label={t("lists.pageSize")}>
            <Segmented
              label={t("lists.pageSize")}
              value={preferences.pageSize}
              onChange={set("pageSize")}
              options={[
                { value: 25, label: "25" },
                { value: 50, label: "50" },
                { value: 100, label: "100" },
              ]}
            />
          </Setting>
          <Setting label={t("lists.columns")} hint={t("lists.columnsHint")}>
            <Button variant="outline" size="sm" onClick={() => resetPreferences(["tables"])}>
              <RotateCcw aria-hidden /> {t("lists.resetColumns")}
            </Button>
          </Setting>
        </Section>

        <Section title={t("editor.title")}>
          <Setting label={t("editor.secondaryFiles")} hint={t("editor.secondaryFilesHint")}>
            <Segmented
              label={t("editor.secondaryFiles")}
              value={preferences.secondaryFiles}
              onChange={set("secondaryFiles")}
              options={[
                { value: "normal", label: t("editor.secondaryFilesChoices.normal") },
                { value: "dimmed", label: t("editor.secondaryFilesChoices.dimmed") },
                { value: "hidden", label: t("editor.secondaryFilesChoices.hidden") },
              ]}
            />
          </Setting>
          {VIEWS.map(({ key, label, hint, choices }) => (
            <Setting key={key} label={t(label)} hint={t(hint)}>
              <Segmented
                label={t(label)}
                value={preferences[key]}
                onChange={(next) => setPreferences({ [key]: next })}
                options={choices.map(([value, words]) => ({ value, label: t(words) }))}
              />
            </Setting>
          ))}
          {TOGGLES.map(([key, words]) => (
            <Setting
              key={key}
              label={t(`editor.options.${words}`)}
              hint={t(`editor.options.${words}Hint`)}
            >
              <Switch
                aria-label={t(`editor.options.${words}`)}
                checked={preferences[key]}
                onCheckedChange={set(key)}
              />
            </Setting>
          ))}
          <Setting label={t("editor.options.size")} hint={t("editor.options.sizeHint")}>
            <Segmented
              label={t("editor.options.size")}
              value={preferences.codeSize}
              onChange={set("codeSize")}
              options={(["small", "medium", "large"] as const).map((value) => ({
                value,
                label: t(`editor.options.sizes.${value}`),
              }))}
            />
          </Setting>
          <Setting label={t("editor.options.colors")} hint={t("editor.options.colorsHint")}>
            <Segmented
              label={t("editor.options.colors")}
              value={preferences.codeColors}
              onChange={set("codeColors")}
              options={(["console", "dark"] as const).map((value) => ({
                value,
                label: t(`editor.options.colorChoices.${value}`),
              }))}
            />
          </Setting>
        </Section>

        <VersionSection />
        <DesktopDownload />

        <Section title={t("keyboard.title")}>
          <Setting label={t("keyboard.shortcuts")} hint={t("keyboard.shortcutsHint")}>
            <Segmented
              label={t("keyboard.shortcuts")}
              value={preferences.shortcuts}
              onChange={set("shortcuts")}
              options={[
                { value: true, label: t("keyboard.on") },
                { value: false, label: t("keyboard.off") },
              ]}
            />
          </Setting>
        </Section>
      </PageBody>
    </>
  );
}
