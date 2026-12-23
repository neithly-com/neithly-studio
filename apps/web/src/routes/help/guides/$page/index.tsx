import { createFileRoute, notFound } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { isGuidePage } from "#src/components/guide/guide-pages";
import { GuideText } from "#src/components/guide/guide-text";

export const Route = createFileRoute("/help/guides/$page/")({
  beforeLoad: ({ params }) => {
    if (!isGuidePage(`guides/${params.page}`)) throw notFound();
  },
  component: GuideRoute,
});

/** A guide of the user guide, in the language of the console. */
function GuideRoute() {
  const { page } = Route.useParams();
  const { i18n } = useTranslation();
  const name = `guides/${page}`;
  if (!isGuidePage(name)) return null;
  return <GuideText page={name} language={i18n.language} />;
}
