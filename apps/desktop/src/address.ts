/** Where the console is when nothing was chosen: the tool run on this machine (installation guide). */
export const DEFAULT_ADDRESS = "http://localhost:8080";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The address of a tool, as typed, made into its origin. Without a scheme, a machine of the
 * network gets `https` (the tool serves it with Caddy) and this machine gets `http`, which is how
 * the installation guide runs it. Only the origin is kept: the console lives at the root.
 * Returns `undefined` for anything that is not an `http` or `https` address, or that holds a
 * password: the window must never load a `file:` or a `javascript:` address typed in a field.
 */
export function parseAddress(input: string): string | undefined {
  const text = input.trim();
  if (text === "") return undefined;
  let url: URL;
  try {
    url = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? new URL(text) : new URL(`https://${text}`);
    // Typed without a scheme, this machine is served by `http`, the others by `https`.
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && LOCAL_HOSTS.has(url.hostname)) {
      url = new URL(`http://${text}`);
    }
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  if (url.username !== "" || url.password !== "" || url.hostname === "") return undefined;
  return url.origin;
}

export type Navigation = "allow" | "external" | "block";

/**
 * What the window does with an address it is asked to go to. The console and the page that asks
 * for the address are loaded in it; any other `http(s)` address belongs to the browser of the
 * machine, so that nothing but the tool runs in a window that has the desktop's door.
 */
export function decideNavigation(target: string, origin: string, connectPage: string): Navigation {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return "block";
  }
  if (url.origin === origin) return "allow";
  if (url.protocol === "file:" && target.split(/[?#]/)[0] === connectPage) return "allow";
  if (url.protocol === "http:" || url.protocol === "https:") return "external";
  return "block";
}
