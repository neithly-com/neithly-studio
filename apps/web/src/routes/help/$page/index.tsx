import { createFileRoute, notFound } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { isGuidePage } from "#src/components/guide/guide-pages";
import { GuideText } from "#src/components/guide/guide-text";

// In `$page/index.tsx` and not `$page.tsx`: a route file whose name starts with `$` reloads the
// page of a browser test as it renders.
export const Route = createFileRoute("/help/$page/")({
  beforeLoad: ({ params }) => {
    if (!isGuidePage(params.page) || params.page === "README") throw notFound();
  },
  component: GuidePageRoute,
});

/** A page of the user guide, in the language of the console (#567). */
function GuidePageRoute() {
  const { page } = Route.useParams();
  const { i18n } = useTranslation();
  if (!isGuidePage(page)) return null;
  return <GuideText page={page} language={i18n.language} />;
}
