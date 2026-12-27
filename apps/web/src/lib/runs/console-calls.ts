/**
 * What the console itself asks of an API: its admin API, and the OpenAPI its pages are written
 * from. Not the traffic of the application, so its measures and its log leave it out by default.
 * `/admin/v1` and nothing shorter: a project may well have an `/admin` route of its own.
 */
export function isConsolePath(url: string) {
  const path = url.split("?", 1)[0]!;
  return (
    path === "/swagger-json" ||
    path === "/docs-json" ||
    path === "/admin/v1" ||
    path.startsWith("/admin/v1/")
  );
}

/**
 * Whether a line of the log says a request of the console (pino-http writes it under `req`). The
 * other lines of such a request stay: the test mode starts workflows through the admin API, and
 * what they write is what its reader came for.
 */
export function isConsoleLine(text: string) {
  try {
    const line = JSON.parse(text) as { req?: { url?: unknown } } | null;
    return typeof line?.req?.url === "string" && isConsolePath(line.req.url);
  } catch {
    // Cut, or not JSON: nothing tells it apart, so it is shown.
    return false;
  }
}
