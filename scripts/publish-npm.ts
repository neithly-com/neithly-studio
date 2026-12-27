/**
 * Publishes the packages of a folder whose version npm lacks (ADR 0098). Run by `publish-npm.yml`,
 * which npm recognises by itself: no token is read here.
 *
 *     node scripts/publish-npm.ts <folder of the tarballs>
 */
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const REGISTRY = "https://registry.npmjs.org";

export type Packed = { name: string; version: string };
/** `first`: npm does not know the package, and lets no workflow create it. */
export type State = "new" | "published" | "first";

/** Where a version stands on npm. Anything but an answer throws: a guess would publish or skip. */
export async function stateOf(
  { name, version }: Packed,
  get: (url: string) => Promise<Response> = (url) =>
    fetch(url, { signal: AbortSignal.timeout(20_000) }),
): Promise<State> {
  const response = await get(`${REGISTRY}/${name.replace("/", "%2f")}`);
  if (response.status === 404) return "first";
  if (!response.ok) throw new Error(`npm answered ${response.status} for ${name}`);
  const body: unknown = await response.json();
  const versions =
    typeof body === "object" && body !== null && "versions" in body ? body.versions : undefined;
  if (typeof versions !== "object" || versions === null) {
    throw new Error(`npm gave no versions of ${name}`);
  }
  return Object.hasOwn(versions, version) ? "published" : "new";
}

const packedIn = (tarball: string): Packed =>
  JSON.parse(execFileSync("tar", ["-xzOf", tarball, "package/package.json"], { encoding: "utf8" }));

export async function publishAll(
  folder: string,
  {
    read = packedIn,
    state = stateOf,
    publish = (tarball: string) => {
      execFileSync("npm", ["publish", tarball, "--access", "public"], { stdio: "inherit" });
    },
    say = (text: string) => console.log(text),
  } = {},
) {
  const tarballs = readdirSync(folder)
    .filter((file) => file.endsWith(".tgz"))
    // The SDK first (`neithly-com-sdk`, then `neithly-studio`): `extension init` asks npm for it.
    .toSorted()
    .map((file) => join(resolve(folder), file));
  if (tarballs.length === 0) throw new Error(`No package in ${folder}`);
  // All of them are looked up before one is published: npm out of reach publishes nothing.
  const found: { tarball: string; packed: Packed; at: State }[] = [];
  for (const tarball of tarballs) {
    const packed = read(tarball);
    found.push({ tarball, packed, at: await state(packed) });
  }
  for (const { tarball, packed, at } of found) {
    const name = `${packed.name}@${packed.version}`;
    if (at === "published") say(`${name} is on npm already`);
    else if (at === "first") {
      say(`::warning::${packed.name} is not on npm: its owner publishes the first version by hand`);
    } else {
      publish(tarball);
      say(`${name} is published`);
    }
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await publishAll(process.argv[2] ?? "npm-packages");
}
