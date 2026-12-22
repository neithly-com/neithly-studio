import { Check, Copy } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { FEEDBACK_MS } from "#src/lib/polling";
import { copyAndAnnounce } from "#src/lib/ui/clipboard";
import { cn } from "#src/lib/utils";

/** The address that opens an invitation, for whoever is given it. */
export const invitationUrl = (token: string) => `${location.origin}/invitations/${token}`;

/** The link of an invitation on one line, cut where it runs out of room, and its copy button. */
export function InvitationLink({
  token,
  label,
  variant = "outline",
  className,
}: {
  token: string;
  /** What the button copies, for a screen reader: « Copier le lien de l'invitation Lecteur ». */
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const { t } = useTranslation("common");
  const [copied, setCopied] = useState<boolean>();
  useEffect(() => {
    if (copied === undefined) {
      return;
    }
    const timer = setTimeout(() => setCopied(undefined), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const url = invitationUrl(token);
  const said =
    copied === undefined ? t("actions.copy") : copied ? t("copy.done") : t("copy.failed");
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-lg border bg-background p-1 pl-2.5",
        className,
      )}
    >
      <CutText
        as="code"
        title={url}
        className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground"
      >
        {url}
      </CutText>
      <Button
        size="sm"
        variant={variant}
        aria-label={label}
        className="shrink-0"
        onClick={async () => setCopied(await copyAndAnnounce(url))}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {said}
      </Button>
    </div>
  );
}
