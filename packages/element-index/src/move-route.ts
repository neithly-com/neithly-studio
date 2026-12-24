import { type IndexedRoute, readRoutes } from "./routes";
import { sourceOf } from "./syntax";

/** The routes as the problems name them: `GET /orders/:id`. */
const nameOf = (route: IndexedRoute) => `${route.method} ${route.route}`;

/**
 * The lines a method takes in its file: its decorators and the comment right above it, to the end
 * of its last line. A comment between blocks of code is its own, and stays.
 */
function linesOf(text: string, at: { from: number; to: number }) {
  let from = text.lastIndexOf("\n", at.from - 1) + 1;
  // The comment lines that hold on to the method, from the line above it up.
  for (;;) {
    if (from === 0) break;
    const above = text.lastIndexOf("\n", from - 2) + 1;
    if (!/^\s*(\/\*\*|\*|\/\/)/.test(text.slice(above, from))) break;
    from = above;
  }
  const end = text.indexOf("\n", at.to);
  return { from, to: end === -1 ? text.length : end + 1 };
}

/**
 * The text of a controller with the route `route` declared right before the route `before`, the
 * one that takes its requests (« GET /orders/new » before « GET /orders/:id »). Express takes the
 * first route that matches, so the order of the methods is the fix. A refusal, in English, when
 * either route is not in the file or already comes first.
 */
export function moveRouteBefore({
  path,
  text,
  route,
  before,
}: {
  path: string;
  text: string;
  route: string;
  before: string;
}): { text: string } | { refused: string } {
  const routes = readRoutes(path, sourceOf(text));
  const moved = routes.find((one) => nameOf(one) === route);
  const target = routes.find((one) => nameOf(one) === before);
  if (!moved || !target) return { refused: `${route} or ${before} is not in this file anymore.` };
  if (moved.order < target.order) return { refused: `${route} already comes before ${before}.` };
  const [from, to] = [linesOf(text, moved.at), linesOf(text, target.at)];
  // A method nested in the other's lines would be cut in two.
  if (from.from < to.to && to.from < from.to) return { refused: "The two routes overlap." };
  // The blank line that separates the moved method from the next goes with it; the last of the
  // class has none after it, so the one before it goes instead and the spacing stays.
  const blankAfter = text.slice(from.to).startsWith("\n");
  const cut = {
    from:
      blankAfter || from.from === 0
        ? from.from
        : from.from - (text[from.from - 2] === "\n" ? 1 : 0),
    to: blankAfter ? from.to + 1 : from.to,
  };
  const block = `${text.slice(from.from, from.to)}\n`;
  const without = text.slice(0, cut.from) + text.slice(cut.to);
  const insertAt = from.from < to.from ? to.from - (cut.to - cut.from) : to.from;
  return { text: without.slice(0, insertAt) + block + without.slice(insertAt) };
}
