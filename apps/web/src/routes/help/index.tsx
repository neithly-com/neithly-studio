import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { GuideText } from "#src/components/guide/guide-text";

export const Route = createFileRoute("/help/")({
  component: GuideHome,
});

/** The first page of the user guide: what it holds, and the words it uses (#567). */
function GuideHome() {
  const { i18n } = useTranslation();
  return <GuideText page="README" language={i18n.language} />;
}
