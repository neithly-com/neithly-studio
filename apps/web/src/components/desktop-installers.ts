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
    queryFn: async ({ signal }): Promise<Partial<Record<InstallerSystem, string>>> => {
      const response = await fetch(releaseApiUrl(channel), { signal });
      if (response.status === 404) return {};
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const { assets } = (await response.json()) as { assets: { name: string }[] };
      // A release made before the rename holds the installers under their old names.
      const found: Partial<Record<InstallerSystem, string>> = {};
      for (const system of SYSTEMS) {
        const { file, OLD_file } = INSTALLERS[system];
        const name = [file, OLD_file].find((each) => assets.some((asset) => asset.name === each));
        if (name !== undefined) found[system] = name;
      }
      return found;
    },
  });
  return {
    /** The page of the release. */
    releasesUrl: releaseUrl(channel),
    urlOf: (system: InstallerSystem) => installerUrl(system, channel, release.data?.[system]),
    /** The systems with an installer; undefined while unknown. */
    systems: release.data && SYSTEMS.filter((system) => release.data[system] !== undefined),
  };
}
