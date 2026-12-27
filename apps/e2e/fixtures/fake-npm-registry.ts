// A fake npm registry for the e2e: what the executor asks of the registry of the installation
// (ADR 0089) and what pnpm installs from it, for two small packages that exist nowhere else:
//   e2e-clean    1.0.0  a package with no flaw;
//   e2e-flawed   1.0.0  a package the audit reports a critical flaw on (no later version).
// Anything else is read from the real registry (relay). Served: the document of a package, its tarball, the search, and the bulk audit. The weekly
// downloads are not here: they come from another host, and the page leaves them out when that
// service does not answer. Run with `node fixtures/fake-npm-registry.ts`; E2E_REGISTRY_PORT sets
// the port.
import { createHash } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";

import { REGISTRY_PORT } from "#fixtures/servers";

/** The package.json of a package, packed as a registry serves it (a tarball of one file). */
function packed(manifest: object) {
  const content = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  const header = Buffer.alloc(512);
  header.write("package/package.json", 0);
  header.write("0000644\0", 100);
  header.write("0000000\0", 108);
  header.write("0000000\0", 116);
  header.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124);
  header.write("00000000000\0", 136);
  // The checksum is that of the header with spaces in its own place.
  header.write("        ", 148);
  header.write("0", 156);
  header.write("ustar\u000000", 257);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  const padding = Buffer.alloc((512 - (content.length % 512)) % 512);
  return gzipSync(Buffer.concat([header, content, padding, Buffer.alloc(1024)]));
}

const PACKAGES = Object.fromEntries(
  [
    { name: "e2e-clean", version: "1.0.0", description: "A package with no flaw" },
    { name: "e2e-flawed", version: "1.0.0", description: "A package with a critical flaw" },
  ].map((manifest) => {
    const tarball = packed(manifest);
    const integrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
    return [manifest.name, { ...manifest, tarball, integrity }];
  }),
);

/** Old enough for pnpm, which refuses what was published today. */
const PUBLISHED = "2020-01-01T00:00:00.000Z";

/** The answer of the real npm registry to a read of `path`, sent as it came. */
async function relay(path: string, accept: string | undefined, response: ServerResponse) {
  try {
    const upstream = await fetch(`https://registry.npmjs.org${path}`, {
      headers: accept === undefined ? {} : { accept },
    });
    console.log(`Relayed to the real registry: ${path}`);
    response.statusCode = upstream.status;
    response.setHeader("Content-Type", upstream.headers.get("content-type") ?? "application/json");
    response.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    console.warn(`The real registry did not answer for ${path}: ${String(error)}`);
    response.statusCode = 502;
    response.end();
  }
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  const json = (body: unknown, status = 200) => {
    response.statusCode = status;
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(body));
  };
  if (url.pathname === "/health") return json({ ok: true });
  if (url.pathname === "/-/v1/search") {
    const text = url.searchParams.get("text") ?? "";
    const found = Object.values(PACKAGES).filter((one) => one.name.includes(text.trim()));
    return json({
      objects: found.map(({ name, version, description }) => ({
        package: { name, version, description, date: PUBLISHED },
      })),
    });
  }
  if (url.pathname === "/-/npm/v1/security/advisories/bulk") {
    // The flaw of the flawed package, whatever the version asked.
    return json({
      "e2e-flawed": [
        { id: 1, title: "A critical flaw", severity: "critical", url: "https://example.com/flaw" },
      ],
    });
  }
  const [, name = "", file] = url.pathname.split("/");
  const one = PACKAGES[name];
  if (one === undefined) {
    // What the repository itself asks of the registry (its pnpm, named by `packageManager`, which
    // pnpm fetches as a package in a home it has never seen): the real registry answers, the
    // documents untouched, their tarballs being on its own host.
    void relay(url.pathname, request.headers.accept, response);
    return;
  }
  if (file !== undefined) {
    response.end(one.tarball);
    return;
  }
  const tarball = `http://${request.headers.host}/${name}/-/${name}-${one.version}.tgz`;
  return json({
    name,
    description: one.description,
    "dist-tags": { latest: one.version },
    time: { created: PUBLISHED, [one.version]: PUBLISHED },
    versions: {
      [one.version]: {
        name,
        version: one.version,
        description: one.description,
        dist: { tarball, integrity: one.integrity },
      },
    },
  });
});

server.listen(REGISTRY_PORT, "127.0.0.1", () => {
  console.log(`Fake npm registry on ${REGISTRY_PORT}`);
});
