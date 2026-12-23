import { EXTENSION_TIERS } from "@repo/schemas";
import { z } from "zod";

/** The filters of an extensions page and the tab it shows, in its address. */
export const extensionsSearch = z.object({
  q: z.string().optional().catch(undefined),
  tier: z.array(z.enum(EXTENSION_TIERS)).optional().catch(undefined),
  type: z.literal("app-kind").optional().catch(undefined),
  /** Legacy: the extension a side panel was open on; the address now redirects to its page. */
  extension: z.string().optional().catch(undefined),
  /** The tab: the extensions installed here, or the marketplace. */
  view: z.enum(["installed", "discover"]).optional().catch(undefined),
  /** The project open in the sidebar: the extensions its applications use come first. */
  project: z.string().optional().catch(undefined),
});
export type ExtensionsSearch = z.infer<typeof extensionsSearch>;
