import type { InstallResult } from "@repo/extensions/apply";
import type { RouteSettings } from "@repo/schemas";

/**
 * What a plan does with the settings of the routes, as the preview says it: those that come closed,
 * whatever their extension, and those of `slug` that keep an access or a rate limit of the project.
 */
export function routeSettingsOf(
  { closedRoutes, lock }: Pick<InstallResult, "closedRoutes" | "lock">,
  slug: string,
  nameOf: (key: string) => string,
): RouteSettings {
  const closed = closedRoutes.flatMap(({ key, routes }) =>
    routes.map((each) => ({
      extension: key,
      name: nameOf(key),
      state: "closed" as const,
      ...each,
    })),
  );
  const locked = lock.extensions[slug];
  const kept = (locked?.routes ?? []).flatMap(({ method, path }) => {
    const route = `${method} ${path}`;
    const { access, rateLimit } = locked?.overrides[route] ?? {};
    if (access === undefined && rateLimit === undefined) return [];
    if (closed.some((each) => each.extension === slug && each.route === route)) return [];
    return [
      {
        extension: slug,
        name: nameOf(slug),
        state: "kept" as const,
        route,
        from: null,
        own: null,
        ...(access === undefined ? {} : { access }),
        ...(rateLimit === undefined ? {} : { rateLimit }),
      },
    ];
  });
  return [...closed, ...kept];
}
