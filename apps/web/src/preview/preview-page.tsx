import { sayIn } from "@repo/schemas";
import { Check, TriangleAlert, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { ScreenBody } from "#src/components/extension-screens/screen-view";
import { Select } from "#src/components/ui/select";
import { showLanguage } from "#src/i18n/i18n";
import { validScreens } from "#src/lib/extension-screens";
import { type PreviewState, PREVIEW_BRANCH, PREVIEW_PROJECT } from "#src/preview/adapter";

const LANGUAGES = ["en", "fr"] as const;

/**
 * The page of `neithly-studio extension preview` (ADR 0090): the screens of the folder drawn by the
 * components of the console itself, among what the author needs to read them: the texts of each
 * language, what `check` says, and what this preview does not do.
 */
export function PreviewPage({ state, unknown }: { state: PreviewState; unknown: string[] }) {
  const { t, i18n } = useTranslation("preview");
  const screens = useMemo(() => validScreens(state.screens), [state.screens]);
  const [chosen, setChosen] = useState<string | undefined>();
  const current =
    screens.find((one) => `${one.extension}/${one.screen.id}` === chosen) ?? screens[0];
  const documents = state.screens.documents.flatMap((one) => one.declarations);
  const missing = state.languages.find((one) => one.code === i18n.language)?.missing ?? [];

  return (
    <div className="flex h-screen min-h-0 flex-col bg-background text-foreground">
      <header className="flex items-center gap-3 border-b px-6 py-3">
        <h1 className="text-lg font-semibold">{t("title")}</h1>
        <code className="min-w-0 flex-1 truncate rounded-md border bg-card px-3 py-1.5 text-xs">
          {state.folder} · {t("readOnly")}
        </code>
        <label className="flex items-center gap-2 text-sm">
          {t("language")}
          <Select
            className="w-32"
            value={i18n.language}
            onChange={(event) =>
              void showLanguage(event.target.value as (typeof LANGUAGES)[number])
            }
          >
            {LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {code === "fr" ? "Français" : "English"}
              </option>
            ))}
          </Select>
        </label>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[16rem_minmax(0,1fr)_18rem]">
        <nav className="flex flex-col gap-5 overflow-y-auto border-r p-4 text-sm">
          <Group title={t("screens")}>
            {screens.map((one) => {
              const id = `${one.extension}/${one.screen.id}`;
              return (
                <button
                  key={id}
                  type="button"
                  className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left ${
                    one === current ? "bg-accent" : "hover:bg-accent/50"
                  }`}
                  onClick={() => setChosen(id)}
                >
                  <span>{sayIn(i18n.language, one.screen.title, one.messages)}</span>
                  <code className="text-xs text-muted-foreground">{one.screen.id}</code>
                </button>
              );
            })}
          </Group>
          <Group title={t("documents")}>
            {documents.map((one) => (
              <div key={one.id} className="flex items-center justify-between px-2 py-1">
                <code className="text-xs">{one.file}</code>
                <span className="rounded-md border px-1.5 text-xs text-muted-foreground">
                  {t("example")}
                </span>
              </div>
            ))}
          </Group>
          <Group title={t("languages")}>
            {state.languages.map((one) => (
              <div key={one.code} className="flex items-center justify-between px-2 py-1">
                <span>{one.code}</span>
                <span
                  className={`rounded-md border px-1.5 text-xs ${
                    one.missing.length === 0 ? "text-status-completed" : "text-status-waiting"
                  }`}
                >
                  {one.missing.length === 0
                    ? t("complete")
                    : t("missingCount", { count: one.missing.length })}
                </span>
              </div>
            ))}
          </Group>
        </nav>
        <main className="flex min-w-0 flex-col gap-3 overflow-y-auto p-6">
          {state.problems.length > 0 && (
            <div
              role="alert"
              className="rounded-md border border-status-failed/50 bg-status-failed/10 p-3 text-sm"
            >
              <strong>{t("errors", { count: state.problems.length })}</strong>
              <ul className="mt-1 flex flex-col gap-0.5">
                {state.problems.map((line) => (
                  <li key={line}>
                    <code className="text-xs">{line}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {missing.length > 0 && (
            <div className="rounded-md border border-status-waiting/50 bg-status-waiting/10 p-3 text-sm">
              <strong>
                {t("missingTexts", { count: missing.length, language: i18n.language })}
              </strong>{" "}
              {t("fallbackEnglish")} <code className="text-xs">{missing.join(", ")}</code>
            </div>
          )}
          {unknown.length > 0 && (
            <div
              role="alert"
              className="rounded-md border border-status-failed/50 bg-status-failed/10 p-3 text-sm"
            >
              <strong>{t("unknownRoutes")}</strong>
              <ul className="mt-1">
                {unknown.map((line) => (
                  <li key={line}>
                    <code className="text-xs">{line}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {current ? (
            <section
              className={`mx-auto flex w-full flex-col gap-4 rounded-md border border-dashed p-6 ${
                current.screen.width === "wide" ? "max-w-6xl" : "max-w-3xl"
              }`}
            >
              <h2 className="text-2xl font-semibold">
                {sayIn(i18n.language, current.screen.title, current.messages)}
              </h2>
              <ScreenBody
                body={current.screen.body}
                where={{
                  projectId: PREVIEW_PROJECT.id,
                  branch: PREVIEW_BRANCH,
                  extension: current.extension,
                  messages: current.messages,
                  screens,
                  documents: state.screens.documents,
                }}
              />
            </section>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noScreen")}</p>
          )}
        </main>
        <aside className="flex flex-col gap-5 overflow-y-auto border-l p-4 text-sm">
          <Group title={t("checks")}>
            <CheckLine ok label={t("formatKnown")} />
            <CheckLine ok={state.problems.length === 0} label={t("noProblem")} />
            {state.warnings.length > 0 && (
              <div className="flex items-center gap-2 text-status-waiting">
                <TriangleAlert aria-hidden className="size-4" />
                {t("warnings", { count: state.warnings.length })}
              </div>
            )}
          </Group>
          <Group title={t("doesNot")}>
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-muted-foreground">
              <li>{t("notWrite")}</li>
              <li>{t("notSign")}</li>
              <li>{t("notThirdParty")}</li>
              <li>{t("notRun")}</li>
              <li>{t("sampleData")}</li>
            </ul>
          </Group>
        </aside>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </div>
  );
}

function CheckLine({ ok, label }: { ok: boolean; label: string }) {
  const Icon = ok ? Check : X;
  return (
    <div className={`flex items-center gap-2 ${ok ? "" : "text-status-failed"}`}>
      <Icon aria-hidden className="size-4" />
      {label}
    </div>
  );
}
