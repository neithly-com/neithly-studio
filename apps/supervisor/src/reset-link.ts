import { siteAddress } from "#src/config";

/**
 * The address to open for a path of the tool, from SITE_ADDRESS. Without a domain the tool does
 * not know the name it is reached under, so the person fills it in.
 */
export function addressOf(env: NodeJS.ProcessEnv, path: string) {
  const [site = ""] = siteAddress(env).split(/[\s,]+/);
  // Neither the name nor the scheme: a platform in front of the tool may serve it over https.
  if (site.startsWith(":")) return `<the address of your tool>${path}`;
  const origin = /^https?:\/\//.test(site) ? site.replace(/\/+$/, "") : `https://${site}`;
  return `${origin}${path}`;
}
