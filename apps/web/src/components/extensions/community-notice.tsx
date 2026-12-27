import type { ExtensionItem } from "#src/api/generated/api.schemas";

const GITHUB = /^[\w.-]+\/[\w.-]+$/;

/**
 * What an extension that is not official says before anything is added (its line in
 * `ReadBeforeAdding`): the code of an extension runs in the application, with its data and its
 * secrets, so the person adds it only if they trust its author. Nothing blocks "Continue";
 * official extensions say nothing.
 */
export function communityOf(extension: ExtensionItem) {
  if (extension.tier === "official") return undefined;
  const { repository, folder, ref } = extension.source;
  const author = repository.split("/")[0] ?? repository;
  const href = GITHUB.test(repository)
    ? `https://github.com/${repository}/tree/${ref}${folder === "" || folder === "." ? "" : `/${folder}`}`
    : undefined;
  return { author, href };
}
