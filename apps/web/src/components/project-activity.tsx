import { useParams, useRouter, useRouterState } from "@tanstack/react-router";
import {
  CloudCheck,
  Eye,
  FolderGit2,
  GitPullRequestArrow,
  History,
  Laptop,
  TriangleAlert,
  Unplug,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { useGetRepository, useListProjects } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { ActivityMenu } from "#src/components/activity-menu";
import { ActivityNote } from "#src/components/activity-note";
import { useToolDisk } from "#src/components/disk/disk-alert";
import { guideLink } from "#src/components/guide/guide";
import { useLocalState } from "#src/components/project-status";
import { useFetchRemote } from "#src/components/remote-fetch";
import { inDesktop } from "#src/lib/desktop";
import { formatTenths } from "#src/lib/format";
import { projectEditorLink, projectSettingsLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/** Where the guide says how to free space. */
const HOW = guideLink("installation", "when-the-disk-fills-up");

const gigabytes = (bytes: number) => formatTenths(bytes / 1e9);

/**
 * « Activité », in the header of every page of a project: what is not important enough for a badge
 * of its own. The execution server and the errors of the code keep theirs. Nothing on a page of no
 * project, nor for a header drawn alone, outside the app (a test of its look).
 */
export function PageProjectActivity({ local }: { local: boolean }) {
  return useRouter({ warn: false }) ? <AddressProjectActivity local={local} /> : null;
}

function AddressProjectActivity({ local }: { local: boolean }) {
  const { project: ref } = useParams({ strict: false }) as { project?: string };
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (candidate) => candidate.slug === ref || candidate.id === ref,
  );
  if (!ref || !project) return null;
  return (
    <>
      <ActivityMenu />
      <ProjectRows project={project} local={local} />
    </>
  );
}

/** The rows the bar itself brings: the remote, Local, the disk, the role. Drawn in the menu. */
function ProjectRows({ project, local }: { project: Project; local: boolean }) {
  return (
    <>
      <RepositoryRows project={project} />
      {inDesktop() && <LocalRow project={project} wanted={local} />}
      <DiskRow />
      <ReadOnlyRow />
    </>
  );
}

function RepositoryRows({ project }: { project: Project }) {
  const { t } = useTranslation(["projects", "editor"]);
  const repository = useGetRepository(project.id);
  const { state, fetching, fetchNow } = useFetchRemote(project.id);
  const canWrite = useCanWrite();
  const inEditor = useRouterState({
    select: (current) => current.location.pathname.includes("/editor"),
  });
  const settings = projectSettingsLink(project.slug, "repository");
  const data = repository.data;
  if (!data) return null;
  if (data.createdAt === null) {
    return (
      <ActivityNote
        order={10}
        tone="warning"
        counts={false}
        icon={<FolderGit2 aria-hidden />}
        title={t("projects:status.noRepository")}
        detail={t("projects:status.noRepositoryHint")}
        link={settings}
      />
    );
  }
  const answer = state.data;
  const rewritten = answer?.branches.find((branch) => branch.lost > 0);
  const ahead = answer?.branches.reduce((sum, branch) => sum + branch.ahead, 0) ?? 0;
  return (
    <>
      {data.remote === null && (
        <ActivityNote
          order={10}
          tone="warning"
          counts={false}
          icon={<TriangleAlert aria-hidden />}
          title={t("projects:status.noRemote")}
          detail={t("projects:status.noRemoteHint")}
          link={settings}
        />
      )}
      {data.remote !== null && answer?.state === "unreachable" && canWrite && (
        <ActivityNote
          order={11}
          tone="danger"
          icon={<Unplug aria-hidden />}
          title={t("projects:status.remoteDown")}
          detail={t("projects:status.remoteDownHint")}
          link={settings}
        />
      )}
      {/* The editor shows the history it rewrote beside its branch select. */}
      {!inEditor && answer && answer.state !== "unreachable" && rewritten && canWrite && (
        <ActivityNote
          order={11}
          tone="danger"
          icon={<History aria-hidden />}
          title={t("editor:branch.rewrittenOn", { branch: rewritten.name })}
          detail={t("editor:branch.rewrittenText", {
            branch: rewritten.name,
            count: rewritten.lost,
          })}
          link={projectEditorLink(project.slug, { branch: rewritten.name })}
        />
      )}
      {/* The editor shows the commits pushed from outside beside its branch select. */}
      {!inEditor &&
        answer &&
        answer.state !== "unreachable" &&
        !rewritten &&
        ahead > 0 &&
        canWrite && (
          <ActivityNote
            order={12}
            tone="warning"
            icon={<GitPullRequestArrow aria-hidden />}
            title={
              fetching ? t("editor:branch.fetching") : t("editor:branch.onRemote", { count: ahead })
            }
            detail={t("projects:status.remoteAheadHint")}
            disabled={fetching}
            onPress={() => void fetchNow()}
          />
        )}
      {data.remote !== null && answer?.state !== "unreachable" && ahead === 0 && !rewritten && (
        <ActivityNote
          order={13}
          icon={<CloudCheck aria-hidden />}
          title={t("projects:status.remoteTitle")}
          detail={t("projects:status.remote", { url: data.remote.url })}
          link={settings}
        />
      )}
    </>
  );
}

function LocalRow({ project, wanted }: { project: Project; wanted: boolean }) {
  const { t } = useTranslation("projects");
  const state = useLocalState(project, wanted);
  if (state.kind === "none" || state.kind === "checking") return null;
  const tone = state.kind === "unverified" ? "warning" : "neutral";
  const detail = {
    unlinked: t("status.localUnlinkedHint"),
    unverified: t("status.localUncheckedHint"),
    up: t("status.localUp"),
    off:
      state.kind === "off" && state.url
        ? t("status.localOffAt", { url: state.url })
        : t("status.localOffHint"),
  }[state.kind];
  return (
    <ActivityNote
      order={20}
      tone={tone}
      counts={false}
      icon={
        state.kind === "up" || state.kind === "unverified" ? (
          <Laptop aria-hidden />
        ) : (
          <Unplug aria-hidden />
        )
      }
      title={t("status.localTitle")}
      detail={detail}
      link={state.link}
    />
  );
}

function DiskRow() {
  const { t } = useTranslation("shell");
  const disk = useToolDisk();
  // The editor lists the disk among its errors and warnings: one counter.
  const inEditor = useRouterState({
    select: (current) => current.location.pathname.includes("/editor"),
  });
  if (disk?.level !== "low" || inEditor) return null;
  return (
    <ActivityNote
      order={30}
      tone="warning"
      icon={<TriangleAlert aria-hidden />}
      title={t("disk.server")}
      detail={t("disk.lowRow", {
        free: gigabytes(disk.free ?? 0),
        total: gigabytes(disk.total ?? 0),
      })}
      link={HOW}
    />
  );
}

function ReadOnlyRow() {
  const { t } = useTranslation("shell");
  const canWrite = useCanWrite();
  if (canWrite) return null;
  return (
    <ActivityNote
      order={40}
      icon={<Eye aria-hidden />}
      title={t("readOnly")}
      detail={t("readOnlyHint")}
    />
  );
}
