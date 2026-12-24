import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  insertCompletionText,
  pickedCompletion,
} from "@codemirror/autocomplete";
import { type Diagnostic, forceLinting, linter } from "@codemirror/lint";
import { type Extension, Facet, StateEffect, type Text } from "@codemirror/state";
import { type EditorView, hoverTooltip, ViewPlugin, type ViewUpdate } from "@codemirror/view";

import { styleOf } from "#src/lib/editor/code-tokens";
import {
  type CompletionAnswer,
  type CompletionItem,
  completionItemsOf,
  completionKindOf,
  inServerOrder,
  type Position,
  type Range,
} from "#src/lib/editor/completion-items";
import { highlightLines, languageOfFence } from "#src/lib/editor/highlight-code";
import { isMissingModule } from "#src/lib/editor/install-due";
import { type LanguageServerClient, ROOT } from "#src/lib/editor/language-server";
import type { LanguageId, ShownFile } from "#src/lib/editor/open-files";
import { plainMessage } from "#src/lib/editor/typescript-messages";

// The language server in CodeMirror (ADR 0019): the file sent before each question, completion, the
// errors of TypeScript as the project's own `tsc` finds them, and what a name is on hover.

/** A position of the language server: a line, and a character in UTF-16, as CodeMirror counts. */
export function positionOf(doc: Text, offset: number): Position {
  const line = doc.lineAt(offset);
  return { line: line.number - 1, character: offset - line.from };
}

export function offsetOf(doc: Text, { line, character }: Position) {
  if (line >= doc.lines) return doc.length;
  const at = doc.line(line + 1);
  return Math.min(at.from + character, at.to);
}

type Hover = { contents: string | { value: string } | (string | { value: string })[] };

type DiagnosticReport = {
  kind: string;
  items?: { range: Range; severity?: number; message: string; tags?: number[] }[];
};

const SEVERITIES = ["error", "error", "warning", "info", "hint"] as const;

/** An error of TypeScript in a file, its line counted from 0. */
export interface FileError {
  line: number;
  character: number;
  message: string;
}

/** The errors of a file no editor shows: undefined when the server does not answer. */
export async function errorsOf(
  client: LanguageServerClient,
  path: string,
): Promise<FileError[] | undefined> {
  try {
    const report = await client.request<DiagnosticReport | null>("textDocument/diagnostic", {
      textDocument: { uri: `${ROOT}${path}` },
    });
    return (report?.items ?? [])
      .filter((item) => SEVERITIES[item.severity ?? 1] === "error")
      .map(({ range, message }) => ({ ...range.start, message }));
  } catch {
    return undefined;
  }
}

/** An error said in plain words, with what TypeScript said under it: what one searches for. */
function messageDom(plain: string, original: string) {
  const box = document.createElement("div");
  const said = document.createElement("p");
  said.textContent = plain;
  const raw = document.createElement("p");
  raw.className = "cm-diagnosticOriginal";
  raw.textContent = original;
  box.append(said, raw);
  return box;
}

/**
 * The tags of a diagnostic (the client declares it reads them): unused code (1), greyed, and
 * deprecated code (2), struck through, by the class of its mark (codemirror-look.ts).
 */
const TAG_CLASSES: Record<number, string> = { 1: "cm-unnecessary", 2: "cm-deprecated" };

/**
 * The file opened in the language server. Its errors, asked 400 ms after the editor was made, got
 * no answer while the server started (a `tsc --lsp` takes seconds): they are asked again then. So
 * are they when the server is told a draft of another file, which this one may import.
 */
const errorsDue = StateEffect.define();

/**
 * The characters a completion is asked after as soon as they are typed, and said with: some of
 * those TypeScript declares as its trigger characters (. " ' ` / @ < # space *). It refuses any
 * other character, so a completion asked as a name is typed, or by Ctrl+Space, is invoked, with
 * none.
 */
const TRIGGER = /^[.'"/@<]$/;

/**
 * What picking an item writes: the text of its edit over the whole range the server gave, which
 * may start before the word CodeMirror completes (`file-pa` in `./file-pa`, where CodeMirror
 * completes `pa`), as moved by what was typed since the question; or its text over the word.
 */
function applyOf(
  item: CompletionItem,
  asked: Text,
  word: number,
  pos: number,
): Completion["apply"] {
  const edit = item.textEdit;
  // An insert-replace edit is written over its insert range, as a plain edit over its range.
  const range = edit && ("range" in edit ? edit.range : edit.insert);
  if (!edit || !range) return edit?.newText ?? item.insertText ?? item.label;
  const start = offsetOf(asked, range.start);
  const end = offsetOf(asked, range.end);
  return (view, completion, from, to) => {
    // CodeMirror maps the word and the cursor through what was typed: the range moves with them.
    const at = Math.max(0, start + (from - word));
    const until = Math.min(view.state.doc.length, Math.max(at, end + (to - pos)));
    view.dispatch({
      ...insertCompletionText(view.state, edit.newText, at, until),
      annotations: pickedCompletion.of(completion),
    });
  };
}

/**
 * What a picked item writes besides its word: the `import` of a name the file does not have yet.
 * TypeScript gives it only once asked about the item (`completionItem/resolve`); it is asked at
 * once, before the server hears of the word written, so that its positions are those of the text
 * the list was asked of.
 */
function writingImports(
  apply: Completion["apply"],
  item: CompletionItem,
  asked: Text,
  resolve: (item: CompletionItem) => Promise<CompletionItem | undefined>,
): Completion["apply"] {
  if (!item.additionalTextEdits?.length && item.data === undefined) return apply;
  return (view, completion, from, to) => {
    const answer = item.additionalTextEdits?.length ? Promise.resolve(item) : resolve(item);
    if (typeof apply === "function") {
      apply(view, completion, from, to);
    } else {
      view.dispatch({
        ...insertCompletionText(view.state, apply ?? item.label, from, to),
        annotations: pickedCompletion.of(completion),
      });
    }
    void answer.then((resolved) => {
      const edits = resolved?.additionalTextEdits ?? [];
      if (edits.length === 0 || !view.dom.isConnected || view.state.readOnly) return;
      const changes = edits.map((edit) => ({
        from: offsetOf(asked, edit.range.start),
        to: offsetOf(asked, edit.range.end),
        insert: edit.newText,
      }));
      // Changed there since the list was asked: the places would not be the same.
      const reach = Math.max(...changes.map((change) => change.to));
      if (view.state.sliceDoc(0, reach) !== asked.sliceString(0, reach)) return;
      view.dispatch({ changes, userEvent: "input.complete" });
    });
  };
}

/** Code in colour, as the editor draws it: its tokens as spans of text. */
function codeDom(code: string, fence: string) {
  const pre = document.createElement("pre");
  highlightLines(code, languageOfFence(fence)).forEach((line, index) => {
    if (index > 0) pre.append("\n");
    for (const token of line) {
      const style = styleOf(token.classes);
      if (style === undefined) {
        pre.append(token.text);
        continue;
      }
      const span = document.createElement("span");
      span.textContent = token.text;
      Object.assign(span.style, style);
      span.dataset.token = token.classes;
      pre.append(span);
    }
  });
  return pre;
}

/** `code`, **bold**, *emphasis* and the label of a [link](…): what TypeScript writes in its text. */
const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_|\[([^\]]+)\]\([^)]*\)/g;

/** A paragraph of Markdown as text and elements made here: never HTML of the server. */
function paragraphDom(text: string) {
  const paragraph = document.createElement("p");
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    paragraph.append(text.slice(at, match.index));
    const [, code, strong, emphasis, underscored, label] = match;
    const element = document.createElement(
      code !== undefined ? "code" : strong !== undefined ? "strong" : label ? "span" : "em",
    );
    element.textContent = code ?? strong ?? emphasis ?? underscored ?? label ?? "";
    paragraph.append(element);
    at = match.index + match[0].length;
  }
  paragraph.append(text.slice(at));
  return paragraph;
}

/**
 * What a hover says, from the Markdown of the server: its code in blocks of their own, coloured as
 * the editor colours it, its text in paragraphs with its `code`, bold and emphasis. Made of text
 * nodes only: never HTML of the server.
 */
export function hoverDom(markdown: string) {
  const dom = document.createElement("div");
  dom.className = "cm-lsp-hover";
  const fences = /```([\w-]*)\n?([\s\S]*?)(?:```|$)/g;
  let at = 0;
  const prose = (text: string) => {
    for (const block of text.split(/\n\s*\n/)) {
      const paragraph = block.replace(/\s*\n\s*/g, " ").trim();
      if (paragraph !== "") dom.append(paragraphDom(paragraph));
    }
  };
  for (const match of markdown.matchAll(fences)) {
    prose(markdown.slice(at, match.index));
    const code = (match[2] ?? "").replace(/\s+$/, "");
    if (code !== "") dom.append(codeDom(code, match[1] ?? ""));
    at = match.index + match[0].length;
  }
  prose(markdown.slice(at));
  return dom;
}

/** What the editor of a file can ask its language server, beside what the extension asks itself. */
export interface FileServer {
  /** The name the server knows the file by: `file:///projet/apps/api/src/main.ts`. */
  uri: string;
  /**
   * A question about the file, its text sent first if it changed: no answer (`undefined`) while
   * the server is not ready, nor when it fails or does not answer in time.
   */
  ask: <T>(view: EditorView, method: string, params: object) => Promise<T | undefined>;
}

/** The language server of the file an editor shows: none for a file without one. */
export const fileServer = Facet.define<FileServer, FileServer | undefined>({
  combine: (servers) => servers.at(-1),
});

function markdownOf(contents: Hover["contents"]): string {
  if (typeof contents === "string") return contents;
  if (Array.isArray(contents)) return contents.map(markdownOf).join("\n\n");
  return contents.value;
}

/** What the linter pushes of a file (`textDocument/publishDiagnostics`). */
type Published = {
  uri: string;
  diagnostics: { range: Range; severity?: number; message: string; tags?: number[] }[];
};

/** What the linter offers for a diagnostic: a fix is a list of edits of the file. */
type Fix = {
  title: string;
  edit?: { changes?: Record<string, { range: Range; newText: string }[]> };
};

/** How long after a change the linter is told the text: its check runs again from then. */
const LINT_DELAY_MS = 1000;
/** At most this many diagnostics of a file are asked their fixes: the others show without one. */
const FIXES_ASKED = 25;

/**
 * The lint errors of a file (the project's own oxlint, ADR 0019): the text sent to its server a
 * second after a change, the diagnostics it pushes kept, and each one's fixes asked when the
 * editor shows them. `refresh` asks the editor to draw them again.
 */
function lintOf(
  lint: LanguageServerClient,
  uri: string,
  languageId: LanguageId,
  refresh: (view: EditorView) => void,
) {
  let pushed: Published["diagnostics"] = [];
  const plugin = ViewPlugin.fromClass(
    class {
      private file: ShownFile | undefined;
      private timer: number | undefined;
      private destroyed = false;
      private readonly stop: () => void;

      constructor(private readonly view: EditorView) {
        this.stop = lint.onNotification("textDocument/publishDiagnostics", (params) => {
          const published = params as Published;
          if (published.uri !== uri) return;
          pushed = published.diagnostics;
          refresh(this.view);
        });
        void lint.ready.then(
          () => {
            if (this.destroyed) return;
            this.file = lint.files.show(uri, languageId, this.view.state.doc.toString());
          },
          () => {},
        );
      }

      update(update: ViewUpdate) {
        if (!update.docChanged) return;
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(
          () => this.file?.change(this.view.state.doc.toString()),
          LINT_DELAY_MS,
        );
      }

      destroy() {
        this.destroyed = true;
        window.clearTimeout(this.timer);
        this.stop();
        this.file?.hide();
      }
    },
  );

  /** The diagnostics as the editor draws them, each with the fixes the linter offers. */
  const diagnose = async (view: EditorView): Promise<Diagnostic[]> => {
    const doc = view.state.doc;
    return Promise.all(
      pushed.map(async (item, index): Promise<Diagnostic> => {
        const from = offsetOf(doc, item.range.start);
        const to = Math.max(from, offsetOf(doc, item.range.end));
        const markClass = (item.tags ?? []).flatMap((tag) => TAG_CLASSES[tag] ?? []).join(" ");
        const fixes =
          index < FIXES_ASKED && lint.status === "ready"
            ? await lint
                .request<Fix[] | null>("textDocument/codeAction", {
                  textDocument: { uri },
                  range: item.range,
                  context: { diagnostics: [item], only: ["quickfix"] },
                })
                .catch(() => null)
            : null;
        return {
          from,
          to,
          severity: SEVERITIES[item.severity ?? 1] ?? "error",
          message: item.message,
          source: "oxlint",
          ...(markClass ? { markClass } : {}),
          actions: (fixes ?? []).flatMap((fix) => {
            const edits = fix.edit?.changes?.[uri];
            if (!edits) return [];
            return [
              {
                name: fix.title,
                apply: (target: EditorView) => {
                  // Positions of the text the linter read: another text takes no edit of it.
                  if (!target.state.doc.eq(doc)) return;
                  target.dispatch({
                    changes: edits.map((edit) => ({
                      from: offsetOf(doc, edit.range.start),
                      to: offsetOf(doc, edit.range.end),
                      insert: edit.newText,
                    })),
                  });
                },
              },
            ];
          }),
        };
      }),
    );
  };

  return { plugin, diagnose };
}

/**
 * The language server for one file of the editor: opened when the editor shows it, its text
 * sent again before a question when it changed, closed when the editor leaves it. With `lint`,
 * the project's linter beside it: its errors drawn with the type errors.
 */
export function languageServer(
  client: LanguageServerClient,
  path: string,
  languageId: LanguageId,
  lint?: LanguageServerClient,
  /**
   * What is left out of the errors drawn while the project waits for an install (H1): the modules
   * it brings, or all of them (the packages or the configuration TypeScript needs are not there).
   */
  mute: () => "all" | "modules" | undefined = () => undefined,
): Extension {
  const uri = `${ROOT}${path}`;
  const document = { textDocument: { uri } };

  const sync = ViewPlugin.fromClass(
    class {
      /** The file, once it is open. */
      private file: ShownFile | undefined;
      private stopListening: (() => void) | undefined;
      /** Left by the editor (another file, another server): it opens nothing any more. */
      private destroyed = false;
      /** Typed since the text was last sent: it is sent again before the next question only. */
      private dirty = false;

      constructor(private readonly view: EditorView) {
        void client.ready.then(
          () => {
            if (this.destroyed) return;
            this.dirty = false;
            // The text as it is now: what was typed while the server started is in it.
            this.file = client.files.show(uri, languageId, this.view.state.doc.toString());
            this.stopListening = client.files.onDrafts(() => this.lint());
            this.lint();
          },
          () => {},
        );
      }

      /**
       * Asks the errors at once rather than after the delay: CodeMirror forces only a lint that is
       * due, and the first one may have run already.
       */
      private lint() {
        this.view.dispatch({ effects: errorsDue.of(null) });
        forceLinting(this.view);
      }

      /** Sends the text if it changed since: before each question, so that it is about it. */
      flush() {
        if (!this.file || !this.dirty) return;
        this.dirty = false;
        this.file.change(this.view.state.doc.toString());
      }

      update(update: ViewUpdate) {
        if (update.docChanged) this.dirty = true;
      }

      destroy() {
        this.destroyed = true;
        this.stopListening?.();
        this.file?.hide();
      }
    },
  );

  /**
   * A question about the file, its text sent first if it changed: no answer (`undefined`) while
   * the server is not ready, nor when it fails or does not answer in time.
   */
  const ask = async <T>(view: EditorView, method: string, params: object) => {
    if (client.status !== "ready") return undefined;
    try {
      view.plugin(sync)?.flush();
      return await client.request<T>(method, { ...document, ...params });
    } catch {
      return undefined;
    }
  };

  const resolve = async (item: CompletionItem) => {
    try {
      return await client.request<CompletionItem>("completionItem/resolve", item);
    } catch {
      return undefined;
    }
  };

  const complete = async (context: CompletionContext): Promise<CompletionResult | null> => {
    // Read only (a protected branch, a merge on its way): no list whose pick it would refuse.
    if (context.state.readOnly) return null;
    const word = context.matchBefore(/[\w$]*/)?.from ?? context.pos;
    const before = context.state.sliceDoc(context.pos - 1, context.pos);
    const triggered = !context.explicit && TRIGGER.test(before);
    if (!context.explicit && word === context.pos && !triggered) return null;
    const view = context.view;
    if (!view) return null;
    const asked = context.state.doc;
    const answer = await ask<CompletionAnswer>(view, "textDocument/completion", {
      position: positionOf(asked, context.pos),
      context: triggered ? { triggerKind: 2, triggerCharacter: before } : { triggerKind: 1 },
    });
    if (answer === undefined) return null;
    const items = inServerOrder(completionItemsOf(answer));
    const options: Completion[] = items.map((item, index) => {
      const type = completionKindOf(item.kind);
      return {
        label: item.label,
        ...(item.detail ? { detail: item.detail } : {}),
        ...(type ? { type } : {}),
        apply: writingImports(applyOf(item, asked, word, context.pos), item, asked, resolve),
        // The order of TypeScript, which knows what fits here.
        boost: -Math.min(99, index),
      };
    });
    return { from: word, options, validFor: /^[\w$]*$/ };
  };

  const diagnose = async (view: EditorView): Promise<Diagnostic[]> => {
    const report = await ask<DiagnosticReport | null>(view, "textDocument/diagnostic", {});
    const doc = view.state.doc;
    const muted = mute();
    if (muted === "all") return [];
    const items = (report?.items ?? []).filter(
      (item) => muted !== "modules" || !isMissingModule(item.message),
    );
    return items.map((item) => {
      const from = offsetOf(doc, item.range.start);
      const markClass = (item.tags ?? []).flatMap((tag) => TAG_CLASSES[tag] ?? []).join(" ");
      const plain = plainMessage(item.message);
      return {
        from,
        to: Math.max(from, offsetOf(doc, item.range.end)),
        severity: SEVERITIES[item.severity ?? 1] ?? "error",
        message: plain ?? item.message,
        source: "TypeScript",
        ...(plain ? { renderMessage: () => messageDom(plain, item.message) } : {}),
        ...(markClass ? { markClass } : {}),
      };
    });
  };

  const linted = lint
    ? lintOf(lint, uri, languageId, (view) => {
        view.dispatch({ effects: errorsDue.of(null) });
        forceLinting(view);
      })
    : undefined;

  const hover = hoverTooltip(async (view, pos) => {
    const answer = await ask<Hover | null>(view, "textDocument/hover", {
      position: positionOf(view.state.doc, pos),
    });
    const markdown = answer ? markdownOf(answer.contents).trim() : "";
    if (markdown === "") return null;
    return { pos, above: true, create: () => ({ dom: hoverDom(markdown) }) };
  });

  // Its look (`.cm-lsp-hover`) is in the theme of the editor: one style for every file.
  return [
    sync,
    fileServer.of({ uri, ask }),
    autocompletion({ override: [complete] }),
    ...(linted ? [linted.plugin] : []),
    linter(async (view) => [...(await diagnose(view)), ...((await linted?.diagnose(view)) ?? [])], {
      delay: 400,
      needsRefresh: (update) =>
        update.transactions.some((transaction) =>
          transaction.effects.some((effect) => effect.is(errorsDue)),
        ),
    }),
    hover,
  ];
}
