import { X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { DialogShell } from "#src/components/ui/dialog";
import { IconButton } from "#src/components/ui/icon-button";

/**
 * A screenshot of the guide, at the width of the text, and whole on the screen once pressed: the
 * words of a screenshot are too small in the column. The screenshots are taken at twice their size
 * on screen, hence `2x`: one narrower than the column is not stretched.
 */
export function GuideImage({ src, alt }: { src: string; alt: string }) {
  const { t } = useTranslation("shell");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("help.image.enlarge", { alt })}
        className="block max-w-full cursor-zoom-in overflow-hidden rounded-lg border"
      >
        <img srcSet={`${src} 2x`} alt={alt} className="block h-auto max-w-full" />
      </button>
      <DialogShell
        open={open}
        onOpenChange={setOpen}
        label={alt}
        className="relative w-fit max-w-full overflow-hidden"
      >
        <img src={src} alt={alt} className="block max-h-[calc(100svh-2rem)] max-w-full" />
        <IconButton
          size="icon-sm"
          variant="outline"
          label={t("help.image.close")}
          onClick={() => setOpen(false)}
          className="absolute top-2 right-2 bg-popover"
        >
          <X aria-hidden />
        </IconButton>
      </DialogShell>
    </>
  );
}
