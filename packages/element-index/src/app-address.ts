// An HTTP call to another application of the project (G30): `${appUrl("billing")}/invoices`, its
// address read from APP_URL_<ID> by the helper the generator writes in each API (ADR 0033).

/** Where `appUrl` comes from. */
export const APPS_MODULE = "#src/apps/apps";

const ADDRESS = /^`\$\{appUrl\((["'])([a-z0-9-]+)\1\)\}([^`]*)`$/;

/** The application and the path an address written as code names; none for any other. */
export function appAddressOf(code: string) {
  const found = ADDRESS.exec(code);
  return found ? { slug: found[2]!, path: found[3]! } : undefined;
}

/** The address of `path` in the application `slug`, as code; none for a path that ends the text. */
export function appAddressCode(slug: string, path: string) {
  const from = path.trim();
  if (from.includes("`") || from.includes("\\")) return undefined;
  return `\`\${appUrl("${slug}")}${from === "" || from.startsWith("/") ? from : `/${from}`}\``;
}

/** An address as a row of the organigramme shows it: `billing/invoices`. */
export const shownAddress = (code: string | undefined) => {
  const found = code === undefined ? undefined : appAddressOf(code);
  return found && `${found.slug}${found.path}`;
};
