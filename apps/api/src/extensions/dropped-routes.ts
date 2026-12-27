import type { InstallResult } from "@repo/extensions/apply";
import { messageText } from "@repo/extensions/messages";
import type { AcceptedRoutes, DroppedRoutes } from "@repo/schemas";

type Dropped = DroppedRoutes[number];

/** The routes a plan takes out whose access or rate limit the project set, as the preview says them. */
export const droppedOf = (
  { droppedRoutes }: Pick<InstallResult, "droppedRoutes">,
  nameOf: (key: string) => string,
): DroppedRoutes =>
  droppedRoutes.flatMap(({ key, routes }) =>
    routes.map((each) => ({ extension: key, name: nameOf(key), ...each })),
  );

function said({ access, rateLimit }: Dropped) {
  const who = typeof access === "object" ? `the role ${access.role}` : access;
  return [
    ...(who === undefined ? [] : [`the access (${who})`]),
    ...(rateLimit === undefined
      ? []
      : [
          rateLimit === null
            ? "no rate limit"
            : `the rate limit (${rateLimit.requests} requests per ${rateLimit.seconds} s)`,
        ]),
  ].join(" and ");
}

/** Why the plan is not written: one line for each of these routes the person did not accept. */
export function notAccepted(
  result: Pick<InstallResult, "droppedRoutes" | "lock">,
  accepted: AcceptedRoutes = {},
  nameOf: (key: string) => string,
): string[] {
  return droppedOf(result, nameOf)
    .filter(({ extension, route }) => !accepted[extension]?.includes(route))
    .map((each) =>
      messageText({
        code: "routeToAccept",
        name: each.name,
        version: result.lock.extensions[each.extension]?.version ?? "",
        route: each.route,
        what: said(each),
      }),
    );
}
