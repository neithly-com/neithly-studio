import {
  PLACE_COLORS,
  type PlaceColor,
  PROJECT_IMAGE_MAX_BYTES,
  type ProjectImageKind,
} from "@repo/schemas";
import { ImagePlus, Trash2 } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { removeProjectImage, renameProject, setProjectImage } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { Picker } from "#src/components/appearance-fields";
import { FormError } from "#src/components/form";
import { refusalOf, useWriteProject } from "#src/components/project-writes";
import { Button } from "#src/components/ui/button";
import { projectImageUrl, readImageFile } from "#src/lib/project-images";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

/** What sets, replaces and removes one image of a project, with the refusal it met. */
function useProjectImage(project: Project, kind: ProjectImageKind) {
  const { t } = useTranslation("projects");
  const write = useWriteProject();
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<Project>) => {
    setFailure(undefined);
    setBusy(true);
    try {
      const saved = await action();
      write(project.id, (current) => ({
        ...current,
        bannerImageAt: saved.bannerImageAt,
        iconImageAt: saved.iconImageAt,
      }));
    } catch (error) {
      setFailure(refusalOf(error as Error & { status?: number }));
    } finally {
      setBusy(false);
    }
  };
  return {
    busy,
    failure,
    set: async (file: File) => {
      const read = await readImageFile(file, kind);
      if (read.image === undefined) {
        setFailure(
          read.refused === "type"
            ? t("image.refusedType")
            : t("image.refusedSize", {
                max: `${PROJECT_IMAGE_MAX_BYTES[kind] / 1024} KB`,
              }),
        );
        return;
      }
      await run(() => setProjectImage(project.id, kind, read.image));
    },
    remove: () => run(() => removeProjectImage(project.id, kind)),
  };
}

/** The button that opens the file chooser, and the hidden input behind it. */
function ChooseImage({
  label,
  busy,
  onFile,
  describedBy,
}: {
  label: string;
  busy: boolean;
  onFile: (file: File) => void;
  describedBy: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared: choosing the same file again must send it again.
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        aria-describedby={describedBy}
        onClick={() => input.current?.click()}
      >
        <ImagePlus aria-hidden /> {label}
      </Button>
    </>
  );
}

/** One row of the appearance: its title, its preview, its actions, what it takes. */
function ImageRow({
  title,
  hint,
  preview,
  actions,
  failure,
  hintId,
  children,
}: {
  title: string;
  hint: string;
  preview: ReactNode;
  actions: ReactNode;
  failure: string | undefined;
  hintId: string;
  /** What else sets it: a colour of the console. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{title}</span>
      {preview}
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
      <p id={hintId} className="text-sm text-muted-foreground">
        {hint}
      </p>
      <FormError message={failure} />
      {children}
    </div>
  );
}

/**
 * The banner of a project: an image, or one of the colours of the console, seen as it will be at
 * the top of its page. An image or a colour is kept as soon as it is chosen, not with the form.
 */
export function ProjectBannerField({ project }: { project: Project }) {
  const { t } = useTranslation(["projects", "common"]);
  const id = useId();
  const write = useWriteProject();
  const image = useProjectImage(project, "banner");
  const [colorFailure, setColorFailure] = useState<string>();
  const url = projectImageUrl(project, "banner");
  const chooseColor = async (banner: PlaceColor | null) => {
    setColorFailure(undefined);
    try {
      // The name goes with it: the form of the settings sends it whole.
      const saved = await renameProject(project.id, { name: project.name, banner });
      write(project.id, (current) => ({ ...current, banner: saved.banner }));
    } catch (error) {
      setColorFailure(refusalOf(error as Error & { status?: number }));
    }
  };
  return (
    <ImageRow
      hintId={`${id}-hint`}
      title={t("projects:banner.title")}
      hint={t("projects:image.bannerHint", { max: PROJECT_IMAGE_MAX_BYTES.banner / 1024 / 1024 })}
      failure={image.failure ?? colorFailure}
      preview={
        <div
          role="img"
          aria-label={
            url
              ? t("projects:banner.image")
              : project.banner
                ? t("projects:banner.of", {
                    color: t(`projects:appearance.colors.${project.banner}`),
                  })
                : t("projects:banner.none")
          }
          className={cn(
            "grid h-28 place-items-center overflow-hidden rounded-xl border",
            !url && project.banner && PLACE_COLOR[project.banner].swatch,
            !url && !project.banner && "border-dashed text-sm text-muted-foreground",
          )}
        >
          {url ? (
            <img src={url} alt="" className="size-full object-cover" />
          ) : (
            !project.banner && t("projects:banner.none")
          )}
        </div>
      }
      actions={
        <>
          <ChooseImage
            label={url ? t("projects:image.replace") : t("projects:image.choose")}
            busy={image.busy}
            describedBy={`${id}-hint`}
            onFile={(file) => void image.set(file)}
          />
          {url && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={image.busy}
              onClick={() => void image.remove()}
            >
              <Trash2 aria-hidden /> {t("projects:image.remove")}
            </Button>
          )}
        </>
      }
    >
      {url === undefined && (
        <Picker
          legend={t("projects:banner.color")}
          name={`${id}-banner-color`}
          value={project.banner}
          options={PLACE_COLORS.map((key) => ({
            key,
            label: t(`projects:appearance.colors.${key}`),
            look: (
              <span aria-hidden className={cn("size-3.5 rounded-full", PLACE_COLOR[key].swatch)} />
            ),
          }))}
          onChange={(value) => void chooseColor(value)}
        />
      )}
    </ImageRow>
  );
}

/**
 * The image that stands for a project in place of its icon, on its card, its page and the sidebar:
 * its preview is the one of the appearance above (`AppearanceFields`), this is what changes it.
 */
export function ProjectIconImageField({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  const id = useId();
  const image = useProjectImage(project, "icon");
  const url = projectImageUrl(project, "icon");
  return (
    <ImageRow
      hintId={`${id}-hint`}
      title={t("image.iconTitle")}
      hint={t("image.iconHint", { max: PROJECT_IMAGE_MAX_BYTES.icon / 1024 })}
      failure={image.failure}
      preview={
        url ? (
          <img
            src={url}
            alt={t("image.iconAlt")}
            className="size-16 rounded-xl border object-cover"
          />
        ) : null
      }
      actions={
        <>
          <ChooseImage
            label={url ? t("image.replace") : t("image.choose")}
            busy={image.busy}
            describedBy={`${id}-hint`}
            onFile={(file) => void image.set(file)}
          />
          {url && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={image.busy}
              onClick={() => void image.remove()}
            >
              <Trash2 aria-hidden /> {t("image.remove")}
            </Button>
          )}
        </>
      }
    />
  );
}
