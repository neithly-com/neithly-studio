import { useQueries } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { getReadDraftQueryOptions, useListJobs } from "#src/api/generated/api";
import type { Drafts } from "#src/api/generated/api.schemas";
import { drafted } from "#src/components/index-with-drafts";
import { errorsOf } from "#src/components/language-server";
import type { CodeError } from "#src/components/problems/listed";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { type FileLanguage, languageOf } from "#src/lib/editor/files";
import {
  LanguageServerClient,
  type LanguageServerStatus,
  languageServerUrl,
  ROOT,
} from "#src/lib/editor/language-server";
import type { LanguageId } from "#src/lib/editor/open-files";
import { plainMessage } from "#src/lib/editor/typescript-messages";

/** The languages the language server reads, by the id the protocol gives them. */
export const LANGUAGE_IDS: Partial<Record<FileLanguage, LanguageId>> = {
  typescript: "typescript",
  tsx: "typescriptreact",
  javascript: "javascript",
  jsx: "javascriptreact",
};

/**
 * The languages a guest's language server reads (ADR 0032), each in the folder of its
 * application: Python, which Pyright reads for FastAPI.
 */
export const GUEST_LANGUAGE_IDS: Partial<Record<FileLanguage, LanguageId>> = { python: "python" };

/** The folder of `apps/` a file is in, which names the application of a guest's server. */
export function appFolderOf(path: string) {
  return /^apps\/([^/]+)\//.exec(path)?.[1];
}

/** What the status bar says of the language server, and whether « Reconnecter » is offered. */
export const RECONNECTS: Record<LanguageServerStatus, boolean> = {
  connecting: false,
  ready: false,
  "not-installed": true,
  // Its own buttons in the status bar: it goes by itself while it installs.
  installing: false,
  "install-failed": false,
  busy: true,
  unavailable: true,
  closed: true,
};
export const STATUS_TEXT = wordsOf<LanguageServerStatus>(
  [
    "connecting",
    "ready",
    "not-installed",
    "installing",
    "install-failed",
    "busy",
    "unavailable",
    "closed",
  ],
  (status) => i18n.t(`editor:languageServer.${status}`),
);

/** The same, for Pyright, the language server of the Python of a guest. */
export const PYTHON_STATUS_TEXT = wordsOf<LanguageServerStatus>(
  [
    "connecting",
    "ready",
    "not-installed",
    "installing",
    "install-failed",
    "busy",
    "unavailable",
    "closed",
  ],
  // Only the type checker of a branch is installed for the editor, never a guest's server.
  (status) =>
    i18n.t(
      `editor:pythonServer.${status === "installing" || status === "install-failed" ? "not-installed" : status}`,
    ),
);

type Snapshot = { client: LanguageServerClient | null; status: LanguageServerStatus };

/**
 * The connection of an editor, outside React: an effect connects and disconnects it, the page
 * reads its client and status as they change.
 */
class Session {
  private snapshot: Snapshot = { client: null, status: "connecting" };
  private readonly listeners = new Set<() => void>();
  private stop: (() => void) | undefined;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly read = () => this.snapshot;

  private set(snapshot: Snapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }

  connect(url: string, root?: string, lint = false) {
    const client = new LanguageServerClient(url, undefined, root, lint);
    this.stop = client.subscribe((status) => this.set({ client, status }));
    this.set({ client, status: client.status });
    return () => {
      this.stop?.();
      client.close();
      this.set({ client: null, status: "connecting" });
    };
  }
}

/**
 * The language server of a branch, from the first file of code the editor opens until it leaves
 * the branch: one TypeScript in the executor for every file of the branch. With `app`, the one
 * of a guest's application, from the first of its files opened, until another application's.
 */
export function useLanguageServer(
  projectId: string,
  branch: string,
  wanted: boolean,
  app?: string,
  /** `"lint"`: the project's linter instead of its type checker. */
  tool?: "lint",
  /** The branch holds a package change that is not committed (ADR 0089). */
  packageDrafts = false,
) {
  const [started, setStarted] = useState(wanted);
  if (wanted && !started) setStarted(true);
  const [attempt, setAttempt] = useState(0);
  // The next connection asks for another install: the person pressed « Réessayer ».
  const [retry, setRetry] = useState(false);
  const [session] = useState(() => new Session());
  const { client, status } = useSyncExternalStore(session.subscribe, session.read);

  useEffect(() => {
    if (!started) return undefined;
    return session.connect(
      languageServerUrl(projectId, branch, app, tool, retry ? "retry" : "auto", packageDrafts),
      app === undefined ? undefined : `${ROOT}apps/${app}/`,
      tool === "lint",
    );
  }, [session, projectId, branch, app, tool, started, attempt, retry, packageDrafts]);

  return {
    client,
    status,
    /** Connects again; `true` for the install that failed, which is tried once more. */
    reconnect: (again?: boolean) => {
      setRetry(again === true);
      setAttempt((count) => count + 1);
    },
  };
}

/**
 * Connects again the servers that waited for the branch to be installed, once it is: a client
 * never reconnects by itself (`LanguageServerClient`), so a server that answered « not installed »
 * before the first checks stayed so after them, until « Reconnecter » was pressed, and no
 * expression of the drawer was completed meanwhile. The one that answered « installing » (the
 * editor started the install, C14) connects again when no job of the branch runs any more: it
 * starts if the install passed, and says so if it failed.
 */
export function useReconnectWhenInstalled(
  projectId: string,
  branch: string,
  servers: readonly { status: LanguageServerStatus; reconnect: () => void }[],
  /** The head of the branch as the drafts were read: it moves with a commit, or a push. */
  head?: string,
) {
  const installing = servers.some((server) => server.status === "installing");
  // While one is, the jobs are read every two seconds: the install may have started after the
  // last read.
  const poll = { query: { refetchInterval: installing ? 2000 : (false as const) } };
  // The same read as the checks badge, which keeps it fresh while a job runs.
  const jobs = useListJobs(projectId, { branch }, poll);
  const installs = useListJobs(projectId, { branch, kind: "install" }, poll);
  const passed = (jobs.data?.jobs ?? []).filter((job) =>
    job.steps.some((step) => step.name === "install" && step.status === "passed"),
  ).length;
  const reconnectWaiting = useEffectEvent(() => {
    for (const server of servers) if (server.status === "not-installed") server.reconnect();
  });
  // The installs counted when the list was first read: a later one is the install of a commit made
  // since, which may have brought packages the server running now has never seen (a table that
  // adds the database commits `packages/db` and its `drizzle-orm` after TypeScript started, and its
  // files stayed « Cannot find module » until the page was opened again).
  const seen = useRef<{ key: string; passed: number }>(undefined);
  const reconnectAfterInstall = useEffectEvent(() => {
    for (const server of servers) if (server.status === "ready") server.reconnect();
  });
  useEffect(() => {
    if (passed > 0) reconnectWaiting();
    if (!jobs.isSuccess) return;
    // Another branch (or project) is a first read: its count is not a rise of the previous one.
    const key = `${projectId}/${branch}`;
    if (seen.current?.key === key && passed > seen.current.passed) reconnectAfterInstall();
    seen.current = { key, passed };
  }, [passed, jobs.isSuccess, projectId, branch]);

  // A push from outside moves the head with no install after it: the server running keeps the
  // modules it could not resolve before, and the errors stayed until the page was opened again
  // (H1). A commit of this page moves it too, but a job of the branch follows: the rise of the
  // installs above reconnects then, so a head that moves while no job runs is the push.
  const seenHead = useRef<{ key: string; head: string }>(undefined);
  const busy = (jobs.data?.jobs ?? []).some(
    (job) => job.status === "queued" || job.status === "running",
  );
  const busyNow = useRef(busy);
  useEffect(() => {
    busyNow.current = busy;
  });
  useEffect(() => {
    if (head === undefined) return undefined;
    const key = `${projectId}/${branch}`;
    const before = seenHead.current;
    seenHead.current = { key, head };
    if (before?.key !== key || before.head === head) return undefined;
    // A pause for the job of a commit to be listed.
    const timer = setTimeout(() => {
      if (!busyNow.current) reconnectAfterInstall();
    }, 3000);
    return () => clearTimeout(timer);
  }, [head, projectId, branch]);

  const settled =
    installing &&
    jobs.isSuccess &&
    installs.isSuccess &&
    ![...jobs.data.jobs, ...installs.data.jobs].some(
      (job) => job.status === "queued" || job.status === "running",
    );
  const reconnectInstalling = useEffectEvent(() => {
    for (const server of servers) if (server.status === "installing") server.reconnect();
  });
  useEffect(() => {
    if (!settled) return undefined;
    // A pause: what the list says may be one read behind the executor, which then says
    // « installing » again, and the next read settles it.
    const timer = setTimeout(reconnectInstalling, 1500);
    return () => clearTimeout(timer);
  }, [settled]);
}

/**
 * Tells the language server of a branch the drafts of its code (K16), as they are listed and read:
 * it reads the other files in the folder of the branch, which has what is committed only. Nothing
 * is read while the server is not wanted (`client` null).
 *
 * A file with a draft that no editor shows (`shown`) has its errors asked, again as the drafts
 * change: an event created since may be the one it imports.
 */
export function useDraftsInServer(
  client: LanguageServerClient | null,
  projectId: string,
  branch: string,
  drafts: Drafts | undefined,
  counted: {
    shown: string | undefined;
    /** The server's status: files counted are asked again when a server turns ready (H1). */
    status: LanguageServerStatus;
    onErrors: (path: string, errors: CodeError[]) => void;
  },
) {
  const latest = useRef(counted);
  useEffect(() => {
    latest.current = counted;
  });
  const code = useMemo(
    () =>
      client === null
        ? []
        : (drafts?.drafts ?? []).flatMap((draft) => {
            const languageId = LANGUAGE_IDS[languageOf(draft.path)];
            return languageId && draft.encoding === "utf-8" ? [{ draft, languageId }] : [];
          }),
    [client, drafts],
  );
  const read = useQueries({
    queries: code.map(({ draft }) =>
      getReadDraftQueryOptions(
        projectId,
        { branch, path: draft.path },
        {
          query: {
            enabled: draft.kind !== "deleted",
            // As the pane of the file reads it: what it saves is set in the cache.
            staleTime: Number.POSITIVE_INFINITY,
            retry: false,
          },
        },
      ),
    ),
    combine: drafted,
  });
  const head = drafts?.head;
  // The files that had a draft at the last read, to ask again of those that lost it.
  const before = useRef<{ client: LanguageServerClient; paths: string[] }>(undefined);
  // The files whose errors this hook counted, and the server that said it last. A server that
  // connects again after an install (a commit brings the packages) has other answers than the one
  // before: « Cannot find module » counted while the packages were missing stayed on screen until
  // the page was loaded again, as nothing asked those files, no draft left on them, a second time.
  const held = useRef(new Set<string>());
  const askedBy = useRef<LanguageServerClient>(undefined);
  const { status } = counted;
  // Apart from the effect above, which asks nothing before every draft is read: a server turning
  // ready asks again only of the files it counted before it.
  const scope = useRef(`${projectId}/${branch}`);
  useEffect(() => {
    // Another branch has other files and another server: what was counted belongs to the first.
    if (scope.current !== `${projectId}/${branch}`) {
      scope.current = `${projectId}/${branch}`;
      held.current.clear();
      askedBy.current = undefined;
    }
    if (!client || status !== "ready" || askedBy.current === client) return;
    const first = askedBy.current === undefined;
    askedBy.current = client;
    if (first) return;
    for (const path of held.current) {
      if (path === latest.current.shown) continue;
      void errorsOf(client, path).then((found) => {
        if (found === undefined || latest.current.shown === path) return;
        const errors = found.map(({ line, message }) => ({
          line: line + 1,
          message: plainMessage(message) ?? message,
        }));
        if (errors.length === 0) held.current.delete(path);
        latest.current.onErrors(path, errors);
      });
    }
  }, [client, status, projectId, branch]);
  useEffect(() => {
    if (!client || head === undefined) return;
    client.files.setDrafts(
      head,
      code.map(({ draft, languageId }, index) => ({
        uri: `${ROOT}${draft.path}`,
        languageId,
        text: draft.kind === "deleted" ? null : read[index]?.content,
      })),
    );
    const paths = code.map(({ draft }) => draft.path);
    const had = before.current?.client === client ? before.current.paths : [];
    before.current = { client, paths };
    if (client.status !== "ready") return;
    const { shown } = latest.current;
    const count = async (path: string, gone: boolean) => {
      const found = (await errorsOf(client, path))?.map(({ line, message }) => ({
        line: line + 1,
        message: plainMessage(message) ?? message,
      }));
      // Shown since: its editor counts them. A file discarded may be nowhere any more.
      if (latest.current.shown === path || (found === undefined && !gone)) return;
      if (found?.length) held.current.add(path);
      else held.current.delete(path);
      latest.current.onErrors(path, found ?? []);
    };
    for (const { draft } of code) {
      if (draft.kind === "deleted") latest.current.onErrors(draft.path, []);
      else if (draft.path !== shown) void count(draft.path, false);
    }
    for (const path of had) {
      if (path !== shown && !paths.includes(path)) void count(path, true);
    }
  }, [client, head, code, read]);
}

/** The statuses of a server that is not there but may be again: the window tries them. */
const RECONNECTABLE: readonly LanguageServerStatus[] = ["closed", "unavailable", "busy"];
/** How many times the window connects by itself before it leaves « Retry » to the viewer. */
const AUTO_RECONNECTS = 2;

/**
 * Connects a server again for the window of the changes (« TypeScript could not check the files »):
 * the executor closes a server idle for 30 minutes (4408), and a client never connects by itself,
 * so a window opened after a pause found it closed for good. It connects again when the window
 * opens and when the tab is shown again, at most `AUTO_RECONNECTS` times in a row with a pause
 * between them, so that a project already holding its sessions (`busy`) is not asked in a loop.
 */
export function useRetryTypeChecks(
  server: { status: LanguageServerStatus; reconnect: () => void },
  /** The window is open. */
  open: boolean,
) {
  const tries = useRef(0);
  const latest = useRef(server);
  useEffect(() => {
    latest.current = server;
  });
  const { status } = server;
  useEffect(() => {
    if (!open) {
      tries.current = 0;
      return undefined;
    }
    if (status === "ready") {
      tries.current = 0;
      return undefined;
    }
    if (!RECONNECTABLE.includes(status) || tries.current >= AUTO_RECONNECTS) return undefined;
    tries.current += 1;
    const timer = setTimeout(() => latest.current.reconnect(), tries.current * 1000);
    return () => clearTimeout(timer);
  }, [open, status]);
  useEffect(() => {
    if (!open) return undefined;
    const shown = () => {
      if (document.visibilityState !== "visible") return;
      if (!RECONNECTABLE.includes(latest.current.status)) return;
      tries.current = 0;
      latest.current.reconnect();
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [open]);
}
