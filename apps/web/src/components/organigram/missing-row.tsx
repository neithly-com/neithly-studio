import type { MissingRow } from "@repo/element-index";
import { TriangleAlert } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";

import { tableInMessage } from "#src/components/organigram/outline-words";
import type { MakeEdit } from "#src/components/organigram/part-settings";
import { Button } from "#src/components/ui/button";

/**
 * In the drawer of a condition that reads a row which may be missing: what is wrong, and the way
 * out, which has the read fail without a row.
 */
export function MissingRowNotice({
  missing,
  disabled,
  onEdit,
}: {
  missing: MissingRow;
  disabled: boolean;
  onEdit: MakeEdit;
}) {
  const { t } = useTranslation("parts");
  const { name, read, table } = missing;
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-status-waiting/30 bg-status-waiting/10 p-3 text-sm">
      <p className="flex items-center gap-2">
        <TriangleAlert aria-hidden className="size-4 flex-none text-status-waiting" />
        <span>
          <Trans
            ns="parts"
            i18nKey="missingRow.text"
            values={{ name }}
            components={{ code: <code className="font-mono" /> }}
          />
        </span>
      </p>
      <Button
        variant="outline"
        size="xs"
        disabled={disabled}
        onClick={() =>
          void onEdit({
            kind: "no-row",
            at: read,
            fail: {
              status: 404,
              message: t("noRow.readMessage", { table: tableInMessage(table) }),
            },
          })
        }
      >
        {t("missingRow.fail", { name })}
      </Button>
    </div>
  );
}
