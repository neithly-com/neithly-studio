import { Bot } from "lucide-react";
import { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useListConfirmations } from "#src/api/generated/api";
import type { ConfirmationsConfirmationsItem } from "#src/api/generated/api.schemas";
import { Button } from "#src/components/ui/button";
import { announce } from "#src/lib/ui/announce";
import { deferred } from "#src/lib/ui/deferred";
import { pageHeading } from "#src/lib/ui/focus";

/** How often the requests are asked for: an assistant waits for the answer. */
const EVERY_MS = 10_000;

// Its code comes with the first request, not with the first page.
const { preload, Deferred: ConfirmationDialog } = deferred(() =>
  import("#src/components/confirmations/confirmation-dialog").then(
    (module) => module.ConfirmationDialog,
  ),
);

/** What an assistant asks to do, as the sentence of the banner holds it. */
function Asked({ request: { action, keyName } }: { request: ConfirmationsConfirmationsItem }) {
  const { t } = useTranslation("confirmations");
  const components = { code: <code className="font-mono" /> };
  switch (action.kind) {
    case "merge":
      return (
        <Trans
          t={t}
          i18nKey="banner.merge"
          values={{ key: keyName, source: action.source, target: action.target }}
          components={components}
        />
      );
    case "commit":
      return (
        <Trans
          t={t}
          i18nKey="banner.commit"
          values={{ key: keyName, branch: action.branch }}
          components={components}
        />
      );
    case "deploy":
      return (
        <Trans
          t={t}
          i18nKey="banner.deploy"
          values={{ key: keyName, branch: action.branch }}
          components={components}
        />
      );
  }
}

/**
 * Across the top of every page while an assistant waits for this person (ADR 0111): what it asks,
 * and the way to read it. One request at a time, the oldest first. A failed read says nothing: the
 * request is still there at the next one.
 */
export function ConfirmationBanner() {
  const { t } = useTranslation("confirmations");
  const requests = useListConfirmations({
    query: { refetchInterval: EVERY_MS, retry: false },
  });
  const next = requests.data?.confirmations[0];
  // Kept while its dialog is open: once answered, it is no longer among those that wait.
  const [shown, setShown] = useState<ConfirmationsConfirmationsItem>();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      {next && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 border-b border-status-waiting/40 bg-status-waiting/10 px-4 py-2 text-sm md:px-6"
        >
          <Bot aria-hidden className="size-4 flex-none text-status-waiting" />
          <p className="min-w-0 flex-1 wrap-anywhere">
            <Asked request={next} />
          </p>
          <Button
            ref={button}
            size="sm"
            // Only ahead of time: a load that fails is tried again when the dialog opens.
            onPointerEnter={() => void preload().catch(() => {})}
            onClick={() => {
              setShown(next);
              setOpen(true);
            }}
          >
            {t("banner.see")}
          </Button>
        </div>
      )}
      {shown && (
        <ConfirmationDialog
          key={shown.id}
          request={shown}
          open={open}
          onOpenChange={setOpen}
          finalFocus={() =>
            button.current?.isConnected ? button.current : (pageHeading() ?? true)
          }
          onFailure={() => {
            setShown(undefined);
            announce(t("loadFailed"));
          }}
        />
      )}
    </>
  );
}
