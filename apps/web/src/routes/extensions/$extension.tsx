import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { EXTENSION_PAGE_TABS, ExtensionPage } from "#src/components/extensions/extension-page";

export const Route = createFileRoute("/extensions/$extension")({
  // `view`: the tab of the list it was opened from; `project`: the project open in the sidebar.
  validateSearch: z.object({
    tab: z.enum(EXTENSION_PAGE_TABS).optional().catch(undefined),
    view: z.enum(["installed", "discover"]).optional().catch(undefined),
    project: z.string().optional().catch(undefined),
  }),
  component: ExtensionRoute,
});

function ExtensionRoute() {
  const { extension } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ExtensionPage
      // Another extension, another page: nothing typed or chosen carries over.
      key={extension}
      extensionKey={extension}
      search={search}
      onTab={(tab) =>
        void navigate({ search: (previous) => ({ ...previous, tab }), replace: true })
      }
    />
  );
}
