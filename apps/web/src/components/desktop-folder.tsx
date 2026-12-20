import { FolderOpen } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Loading, PageState } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { desktopLocal } from "#src/lib/desktop";

/**
 * In the desktop application, the editor opens a project once it has a folder on this computer
 * (ADR 0054): the clone that Local runs and that the user edits. The first time, the system
 * dialog asks for it; the choice is kept for the project. In a browser there is no folder to ask.
 */
export function DesktopFolderGate({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  const { t } = useTranslation("editor");
  const local = desktopLocal();
  // undefined: not read yet; null: none chosen.
  const [folder, setFolder] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void local?.folder(projectId).then((known) => current && setFolder(known ?? null));
    return () => {
      current = false;
    };
  }, [local, projectId]);

  if (!local || folder) return children;
  if (folder === undefined) return <Loading>{t("folder.loading")}</Loading>;
  return (
    <PageState
      icon={FolderOpen}
      actions={
        <Button
          onClick={() => void local.choose(projectId).then((chosen) => setFolder(chosen ?? null))}
        >
          {t("folder.choose")}
        </Button>
      }
    >
      <p>{t("folder.hint")}</p>
    </PageState>
  );
}
