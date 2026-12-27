import type { UseLabel } from "./permission-uses";
import type { IndexedRoute } from "./routes";
import type { IndexedElement } from "./types";

/** The route a call is in, by the lines of its method (its decorators included). */
export const routeLabel =
  (routes: readonly IndexedRoute[]): UseLabel =>
  (line) => {
    const route = routes.find(({ at }) => at.line <= line && line <= at.endLine);
    return route ? { label: route.route, method: route.method } : undefined;
  };

/** The workflow or event a file declares, by its name, else its slug, else what it is declared as. */
export const elementLabel =
  (elements: readonly IndexedElement[]): UseLabel =>
  () => {
    const named = elements.find(
      (element) => element.kind === "workflow" || element.kind === "event",
    );
    const label =
      named === undefined
        ? undefined
        : (("slug" in named ? named.slug : undefined) ?? named.name ?? named.declaredAs);
    return label === undefined ? undefined : { label };
  };
