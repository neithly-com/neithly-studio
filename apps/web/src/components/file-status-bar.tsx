import { CircleX, RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { Cursor } from "#src/components/file-editor";
import { InstallFailure } from "#src/components/install-failure";
import { Spinner } from "#src/components/ui/busy";
import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import {
  PYTHON_STATUS_TEXT,
  RECONNECTS,
  STATUS_TEXT,
  type useLanguageServer,
} from "#src/components/use-language-server";
import { parseCsv } from "#src/lib/data/csv";
import { type FileLanguage, LANGUAGE_NAMES, lineEndings } from "#src/lib/editor/files";
import type { LanguageServerClient } from "#src/lib/editor/language-server";

export type LanguageServer = ReturnType<typeof useLanguageServer> & {
  /** The linter of the project, for the files of the branch's own code. */
  lint?: LanguageServerClient | null;
};

/** The bar under the editor: the language and its server, the line endings, the caret, the lines. */
export function FileStatusBar({
  projectId,
  branch,
  text,
  table = false,
  language,
  languageServer,
  cursor,
  errors,
  onGoToError,
  readAt,
  onReread,
}: {
  projectId: string;
  branch: string;
  text: string;
  /** A CSV shown as its table: its rows are counted, and there is no caret to say. */
  table?: boolean;
  language: FileLanguage;
  /** The language server, for a file of code only. */
  languageServer: LanguageServer | undefined;
  cursor: Cursor;
  /** The errors TypeScript found in the file: a red line alone was easy to miss (J35). */
  errors: number;
  onGoToError: () => void;
  /** The commit the file was read at: none for a file only its draft has. */
  readAt: string | undefined;
  onReread: () => void;
}) {
  const { t } = useTranslation("editor");
  // Counted once per text, not at each move of the caret.
  const { lines, endings, rows } = useMemo(
    () => ({
      lines: text.split("\n").length,
      endings: lineEndings(text),
      // The lines of the table: the rows under the one that names the columns.
      rows: table ? Math.max(0, parseCsv(text).length - 1) : undefined,
    }),
    [text, table],
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-1 font-mono text-xs text-muted-foreground">
      <span>{LANGUAGE_NAMES[language]}</span>
      {languageServer && (
        <span role="status" className="flex items-center gap-1 font-sans">
          {languageServer.status === "install-failed" ? (
            <InstallFailure
              projectId={projectId}
              branch={branch}
              onRetry={() => languageServer.reconnect(true)}
            />
          ) : languageServer.status === "installing" ? (
            <span className="flex items-center gap-1.5">
              <Spinner className="size-3.5" />
              {STATUS_TEXT.installing}
            </span>
          ) : (
            <span>
              {(language === "python" ? PYTHON_STATUS_TEXT : STATUS_TEXT)[languageServer.status]}
            </span>
          )}
          {RECONNECTS[languageServer.status] && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-xs"
              onClick={() => languageServer.reconnect()}
            >
              {t("bar.reconnect")}
            </Button>
          )}
        </span>
      )}
      {errors > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 font-sans text-xs text-destructive hover:text-destructive"
          aria-label={t("bar.goToError", { count: errors })}
          onClick={onGoToError}
        >
          <CircleX aria-hidden /> {t("bar.errors", { count: errors })}
        </Button>
      )}
      <span>UTF-8 · {endings}</span>
      {rows === undefined ? (
        <>
          <span>{t("bar.cursor", { line: cursor.line, column: cursor.column })}</span>
          <span>{t("bar.lines", { count: lines })}</span>
        </>
      ) : (
        <span>{t("bar.lines", { count: rows })}</span>
      )}
      {readAt !== undefined && (
        <Tooltip content={readAt}>
          <span className="ml-auto whitespace-nowrap">
            {t("bar.readAt", { commit: readAt.slice(0, 7) })}
          </span>
        </Tooltip>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-6 shrink-0 px-1.5 text-xs whitespace-nowrap"
        onClick={onReread}
      >
        <RefreshCw aria-hidden /> {t("bar.readAgain")}
      </Button>
    </div>
  );
}
