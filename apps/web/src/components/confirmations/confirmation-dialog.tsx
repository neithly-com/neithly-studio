import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Clock } from "lucide-react";
import { type ComponentProps, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  authorizeConfirmation,
  getListConfirmationsQueryKey,
  refuseConfirmation,
} from "#src/api/generated/api";
import type { ConfirmationsConfirmationsItem } from "#src/api/generated/api.schemas";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { HeldWarnings, losesData } from "#src/components/confirmations/held-warnings";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { useNow } from "#src/lib/time";
import { hideToast, showToast } from "#src/lib/toasts";

type Request = ConfirmationsConfirmationsItem;

/** What it is about, under the question: the two branches, or the one. */
const targetOf = ({ action }: Request) =>
  action.kind === "merge" ? `${action.source} → ${action.target}` : action.branch;

/**
 * What an assistant asks, for the person of its key to authorise or refuse (ADR 0111). The API does
 * the action itself, once, if it is still the one shown here; when it is not, or when it did not go
 * through, the same dialog says so.
 */
export function ConfirmationDialog({
  request,
  open,
  onOpenChange,
  finalFocus,
}: {
  request: Request;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: ComponentProps<typeof DialogShell>["finalFocus"];
}) {
  const { t } = useTranslation(["confirmations", "common"]);
  const queryClient = useQueryClient();
  const now = useNow();
  const wayOut = useRef<HTMLButtonElement>(null);
  const [sending, setSending] = useState<"authorize" | "refuse">();
  const [failure, setFailure] = useState<string>();
  const [answer, setAnswer] = useState<Request>();
  const { action, projectId, id } = request;
  const lost = losesData(request.warnings);
  const minutes = Math.max(0, Math.ceil((Date.parse(request.expiresAt) - now) / 60_000));
  const ended =
    answer !== undefined && ["stale", "failed", "expired"].includes(answer.state)
      ? answer
      : undefined;

  const say = (text: string) =>
    showToast("confirmation", {
      text,
      closeLabel: t("common:actions.close"),
      onClose: () => hideToast("confirmation"),
    });

  async function send(how: "authorize" | "refuse") {
    setSending(how);
    setFailure(undefined);
    try {
      const ask = how === "authorize" ? authorizeConfirmation : refuseConfirmation;
      const answered = await ask(projectId, id);
      setAnswer(answered);
      if (answered.state === "done") {
        // Branches, drafts, Dev: what the assistant did shows on the page behind.
        void queryClient.invalidateQueries();
        say(t(`done.${action.kind}`, action));
      } else {
        void queryClient.invalidateQueries({ queryKey: getListConfirmationsQueryKey() });
        if (answered.state === "refused") say(t("refused"));
      }
      // Being done elsewhere (another tab): nothing more is asked here.
      if (["done", "refused", "running"].includes(answered.state)) onOpenChange(false);
    } catch (error) {
      setFailure(repositoryRefusal(error));
    } finally {
      setSending(undefined);
    }
  }

  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        // While it is done, the dialog waits for the result.
        if (sending === undefined) onOpenChange(next);
      }}
      // The safe answer, even when a warning above holds something to scroll.
      initialFocus={wayOut}
      finalFocus={finalFocus}
      className="max-w-[32rem] p-5"
    >
      {ended ? (
        <Ended answer={ended} onClose={() => onOpenChange(false)} />
      ) : (
        <div className="flex min-h-0 flex-col gap-3">
          <ConfirmHeading
            title={t(`title.${action.kind}`)}
            target={targetOf(request)}
            risk={lost ? "lost" : "warning"}
          />
          <Consequences>
            <HeldWarnings request={request} />
          </Consequences>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Bot aria-hidden className="size-3.5" />
            <span className="min-w-0 wrap-anywhere">
              {t("askedWith", { key: request.keyName })}
            </span>
            <span className="ml-auto flex items-center gap-1.5 whitespace-nowrap tabular-nums">
              <Clock aria-hidden className="size-3.5" /> {t("expiresIn", { count: minutes })}
            </span>
          </p>
          <FormError message={failure} />
          <ConfirmActions>
            <Button
              ref={wayOut}
              variant="outline"
              disabled={sending !== undefined}
              onClick={() => void send("refuse")}
            >
              {t("refuse")}
            </Button>
            <Button
              variant={lost ? "destructive" : "default"}
              disabled={sending !== undefined}
              onClick={() => void send("authorize")}
            >
              {t(sending === "authorize" ? `doing.${action.kind}` : `authorize.${action.kind}`)}
            </Button>
          </ConfirmActions>
        </div>
      )}
    </DialogShell>
  );
}

/** Authorised too late, or not gone through: what happened, and what the assistant does next. */
function Ended({ answer, onClose }: { answer: Request; onClose: () => void }) {
  const { t } = useTranslation(["confirmations", "common"]);
  const { state, failure, action } = answer;
  const why =
    state === "stale"
      ? t(`stale.${action.kind}`)
      : state === "expired"
        ? t("expired.text")
        : repositoryRefusal({ status: 409, info: failure });
  return (
    <div className="flex flex-col gap-3">
      <ConfirmHeading
        risk="warning"
        title={t(
          state === "stale"
            ? "stale.title"
            : state === "expired"
              ? "expired.title"
              : "failed.title",
        )}
        target={targetOf(answer)}
      />
      <Dialog.Description role="alert" className="text-sm">
        {why}
      </Dialog.Description>
      <ConfirmActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </ConfirmActions>
    </div>
  );
}
