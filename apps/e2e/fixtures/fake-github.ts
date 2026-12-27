// A fake GitHub for the e2e: what the API asks of GitHub to import an extension (ADR 0032), for one
// repository that exists nowhere else, with two versions of its extension:
//   e2e-owner/e2e-kind   v1.0.0 and v1.1.0 (the default branch, main, is at v1.1.0).
// Served: the repository, its tags, the commit of a ref, one file of a ref, and the archive of a
// commit. The API reads it through EXTENSION_GITHUB_API_URL and EXTENSION_GITHUB_CODELOAD_URL, which
// the config of Playwright points here. Run with `node fixtures/fake-github.ts`; E2E_GITHUB_PORT
// sets the port.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

import { GITHUB_PORT } from "#fixtures/servers";
import { tarball } from "#fixtures/tarball";

const REPOSITORY = "e2e-owner/e2e-kind";
const VERSIONS = ["1.0.0", "1.1.0"] as const;

/** The extension.json of one version: an application type, which needs nothing on the server. */
function manifest(version: string) {
  return `${JSON.stringify(
    {
      id: "e2e-kind",
      name: "E2E Kind",
      version,
      description: "An application type for the e2e",
      type: "app-kind",
      appKind: {
        family: "api",
        language: "python",
        capabilities: ["admin"],
        run: { built: ".venv/pyvenv.cfg", start: ["uv", "run", "python", "-m", "app"] },
      },
    },
    null,
    2,
  )}\n`;
}

/** The files of the repository at a version. */
function filesAt(version: string): Record<string, string> {
  return { "extension.json": manifest(version), "README.md": `# E2E Kind ${version}\n` };
}

const COMMITS = Object.fromEntries(
  VERSIONS.map((version) => [
    version,
    createHash("sha1").update(`${REPOSITORY}@${version}`).digest("hex"),
  ]),
);
const NEWEST = VERSIONS[VERSIONS.length - 1]!;

/** The version a tag, the default branch or a commit names, if it is one of the repository. */
function versionOf(ref: string) {
  if (ref === "main") return NEWEST;
  return VERSIONS.find((version) => ref === `v${version}` || ref === COMMITS[version]);
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  const json = (body: unknown) => {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(body));
  };
  const notFound = () => {
    response.statusCode = 404;
    response.end(JSON.stringify({ message: "Not Found" }));
  };
  if (url.pathname === "/health") return json({ ok: true });

  const base = `/repos/${REPOSITORY}`;
  if (url.pathname === base) return json({ id: 4242, default_branch: "main" });
  if (url.pathname === `${base}/tags`) {
    return json(VERSIONS.toReversed().map((version) => ({ name: `v${version}` })));
  }
  if (url.pathname.startsWith(`${base}/commits/`)) {
    const version = versionOf(decodeURIComponent(url.pathname.slice(`${base}/commits/`.length)));
    if (version === undefined) return notFound();
    response.end(COMMITS[version]);
    return;
  }
  if (url.pathname.startsWith(`${base}/contents/`)) {
    const version = versionOf(url.searchParams.get("ref") ?? "");
    const path = decodeURIComponent(url.pathname.slice(`${base}/contents/`.length));
    const files = version === undefined ? {} : filesAt(version);
    const content = Object.hasOwn(files, path) ? files[path] : undefined;
    if (content === undefined) return notFound();
    response.end(content);
    return;
  }
  const archive = url.pathname.match(/^\/([^/]+\/[^/]+)\/tar\.gz\/([0-9a-f]{40})$/);
  if (archive?.[1] === REPOSITORY) {
    const version = versionOf(archive[2]!);
    if (version === undefined) return notFound();
    // GitHub puts every file under one folder, `<name>-<commit>`.
    const folder = `e2e-kind-${archive[2]}`;
    response.end(
      tarball(
        Object.entries(filesAt(version)).map(([path, content]) => ({
          path: `${folder}/${path}`,
          content,
        })),
      ),
    );
    return;
  }
  return notFound();
});

server.listen(GITHUB_PORT, "127.0.0.1", () => {
  console.log(`Fake GitHub on ${GITHUB_PORT}`);
});
