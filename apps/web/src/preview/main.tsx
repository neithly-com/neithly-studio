import "../styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";

import { showLanguage } from "#src/i18n/i18n";
import { installPreviewFetch, type PreviewState } from "#src/preview/adapter";
import { PreviewPage } from "#src/preview/preview-page";
import { createQueryClient } from "#src/query-client";

const queryClient = createQueryClient();
const memory = new Map<string, string>();
const unknown = new Set<string>();

/** Asks the command for the folder as it is, again when its version changes. */
function Preview() {
  const { t } = useTranslation("preview");
  const [state, setState] = useState<PreviewState>();
  const [failed, setFailed] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const current = useRef<PreviewState | undefined>(undefined);
  useEffect(() => {
    const restore = installPreviewFetch({
      state: () => current.current!,
      memory,
      unknown: (error) => {
        unknown.add(`${error.method} ${error.path}`);
        setLines([...unknown]);
      },
    });
    let stopped = false;
    const read = async () => {
      try {
        const answer = await fetch("/__preview/state");
        const next = (await answer.json()) as PreviewState;
        setFailed(false);
        if (stopped || next.version === current.current?.version) return;
        current.current = next;
        setState(next);
        // What the screens read follows the folder, not what they read a moment ago.
        void queryClient.invalidateQueries();
      } catch {
        setFailed(true);
      }
    };
    void read();
    const timer = setInterval(() => void read(), 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
      restore();
    };
  }, []);
  if (!state) return <p className="p-6 text-sm">{failed ? t("stopped") : "…"}</p>;
  return <PreviewPage state={state} unknown={lines} />;
}

await showLanguage("en").catch(() => {});
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Preview />
    </QueryClientProvider>
  </StrictMode>,
);
