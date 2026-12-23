import { createFileRoute, notFound } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { isGuidePage } from "#src/components/guide/guide-pages";
import { GuideText } from "#src/components/guide/guide-text";

export const Route = createFileRoute("/help/reference/$page/")({
  beforeLoad: ({ params }) => {
    if (!isGuidePage(`reference/${params.page}`)) throw notFound();
  },
  component: ReferenceRoute,
});

/** A page of the reference of the user guide, in the language of the console. */
function ReferenceRoute() {
  const { page } = Route.useParams();
  const { i18n } = useTranslation();
  const name = `reference/${page}`;
  if (!isGuidePage(name)) return null;
  return <GuideText page={name} language={i18n.language} />;
}
