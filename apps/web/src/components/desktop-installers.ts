import { useQuery } from "@tanstack/react-query";

import { useToolVersion } from "#src/components/tool-version/use-tool-version";
import {
  INSTALLERS,
  installerUrl,
  type InstallerSystem,
  releaseApiUrl,
  releaseUrl,
} from "#src/lib/desktop";

const SYSTEMS = Object.keys(INSTALLERS) as InstallerSystem[];

/** The installers a release has, by system, under the name it gives them. */
type Found = Partial<Record<InstallerSystem, string>>;

/** What GitHub answered, kept in the tab: `systems` is null when it did not say. */
interface Kept {
  at: number;
  systems: Found | null;
}

const KEPT_MS = 60 * 60 * 1000;
const keyOf = (channel: string) => `neithly-studio.desktop-installers.${channel}`;

/**
 * The query cache ends with the page, and the header asks on every one: each reload asked GitHub
 * again, which refuses an address past 60 requests an hour, with an error in the console each time.
 */
function keptAnswer(channel: string): Kept | undefined {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(keyOf(channel)) ?? "null") as Kept | null;
    return kept && Date.now() - kept.at < KEPT_MS ? kept : undefined;
  } catch {
    // Storage closed or unreadable: GitHub is asked.
    return undefined;
  }
}

function keep(channel: string, systems: Found | null) {
  try {
    const kept: Kept = { at: Date.now(), systems };
    window.sessionStorage.setItem(keyOf(channel), JSON.stringify(kept));
  } catch {
    // Nothing to keep it in: the next page asks again.
  }
}

async function askGitHub(channel: string, signal: AbortSignal): Promise<Found | null> {
  const response = await fetch(releaseApiUrl(channel), { signal });
  if (response.status === 404) return {};
  if (!response.ok) return null;
  const { assets } = (await response.json()) as { assets: { name: string }[] };
  // A release made before the rename holds the installers under their old names.
  const found: Found = {};
  for (const system of SYSTEMS) {
    const { file, OLD_file } = INSTALLERS[system];
    const name = [file, OLD_file].find((each) => assets.some((asset) => asset.name === each));
    if (name !== undefined) found[system] = name;
  }
  return found;
}

/** The channel the instance follows; undefined until the tool says. */
function useChannel() {
  const version = useToolVersion();
  // Wait for the channel, or the first answer would be about the wrong release.
  return version.isPending ? undefined : (version.data?.channel ?? "main");
}

/** The page of the release with the installers of the instance's branch: no call to GitHub. */
export const useReleasesUrl = () => releaseUrl(useChannel());

/**
 * Where the installers of the desktop application are, for the branch this instance follows (a
 * `dev` or `staging` instance gets the installers of its own branch, which `desktop.yml`
 * publishes; any other, the last release), and which of them are there. `systems` is undefined
 * while it is read, and when GitHub cannot be reached: the links are then shown as they are, as a
 * 404 is better than hiding an installer that may be there. Empty, none is published yet.
 */
export function useInstallers() {
  const channel = useChannel();
  const release = useQuery({
    queryKey: ["desktop-installers", channel],
    enabled: channel !== undefined,
    retry: false,
    staleTime: 10 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const kept = keptAnswer(channel!);
      if (kept) return kept.systems;
      const systems = await askGitHub(channel!, signal);
      keep(channel!, systems);
      return systems;
    },
  });
  return {
    /** The page of the release. */
    releasesUrl: releaseUrl(channel),
    urlOf: (system: InstallerSystem) => installerUrl(system, channel, release.data?.[system]),
    /** The systems with an installer; undefined while unknown. */
    systems: release.data ? SYSTEMS.filter((system) => release.data?.[system]) : undefined,
  };
}
