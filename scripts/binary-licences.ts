// Writes the licences of the code compiled into Caddy and Valkey, which the image ships beside
// their binaries (`docker/licenses`): `node scripts/binary-licences.ts`, after raising either
// version in the Dockerfile. It needs `go`, `tar` and the network.
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const root = new URL("../", import.meta.url);

const NOTICE_FILE = /^(licen[cs]e|copying|notice|patents|copyright)([-.].*)?$/i;
// What is Valkey's own, or Redis's before it: `valkey.txt` covers it. A line that names someone
// else with them is not.
const OWN = /redis|valkey|salvatore|sanfilippo|amazon/i;
const isOwn = (line: string) => OWN.test(line) && !/\band\b/.test(line);

const run = (command: string, args: string[], cwd: string) =>
  execFileSync(command, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

async function download(url: string, file: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
}

/**
 * The licence files of a folder, as [path, text]. Those below its root too: a package inside a
 * module may be someone else's work.
 */
async function noticesIn(folder: string) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter(
      (entry) =>
        entry.isFile() && NOTICE_FILE.test(entry.name) && !/\.(go|[ch])$/i.test(entry.name),
    )
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .filter((path) => !path.split("/").includes("testdata"));
  return Promise.all(
    paths.sort().map(async (path) => [path, await readFile(join(folder, path), "utf8")] as const),
  );
}

/** Each text once, after the names of everything it covers. */
function grouped(title: string, notices: readonly (readonly [string, string])[]) {
  const texts = new Map<string, string[]>();
  for (const [name, text] of notices) {
    const trimmed = text.replaceAll("\r\n", "\n").trim();
    texts.set(trimmed, [...(texts.get(trimmed) ?? []), name]);
  }
  const rule = "=".repeat(80);
  const parts = [...texts].map(
    ([text, names]) => `${rule}\n${names.join("\n")}\n${rule}\n\n${text}`,
  );
  return `${title}\n\n${parts.join("\n\n")}\n`;
}

async function caddy(version: string, work: string) {
  const archive = `caddy_${version}_linux_amd64.tar.gz`;
  await download(
    `https://github.com/caddyserver/caddy/releases/download/v${version}/${archive}`,
    join(work, archive),
  );
  run("tar", ["-xzf", archive, "caddy"], work);
  const info = run("go", ["version", "-m", "caddy"], work);
  const goVersion = /^caddy: (go[\d.]+)/.exec(info)?.[1];
  const modules = [...info.matchAll(/^\tdep\t(\S+)\t(\S+)/gm)].map(
    ([, path, at]) => `${path}@${at}`,
  );
  if (!goVersion || modules.length === 0) throw new Error("No build information in caddy");

  const goLicence = await fetch(`https://raw.githubusercontent.com/golang/go/${goVersion}/LICENSE`);
  if (!goLicence.ok) throw new Error(`No licence for ${goVersion}`);
  const notices: (readonly [string, string])[] = [
    [`Go standard library and runtime ${goVersion}`, await goLicence.text()],
  ];
  const downloaded = run("go", ["mod", "download", "-json", ...modules], work);
  const folders = [...downloaded.matchAll(/"Dir": ("(?:[^"\\]|\\.)*")/g)].map(
    ([, dir]) => JSON.parse(dir!) as string,
  );
  if (folders.length !== modules.length) throw new Error("A module of caddy was not downloaded");
  for (const [index, folder] of folders.entries()) {
    const found = await noticesIn(folder);
    if (found.length === 0) throw new Error(`No licence file in ${modules[index]}`);
    notices.push(...found.map(([name, text]) => [`${modules[index]} (${name})`, text] as const));
  }
  return grouped(`Licences of the code compiled into Caddy ${version}.`, notices);
}

/** The comments of a source that name a copyright holder. */
function headers(source: string, skip?: (line: string) => boolean) {
  const comments = source.match(/\/\*[\s\S]*?\*\/|(?:^\/\/.*\n)+/gm) ?? [];
  return comments.filter((comment) =>
    comment
      .split("\n")
      .some((line) => /copyright\s*(\(c\)|\d{4})|copyright:/i.test(line) && !skip?.(line)),
  );
}

async function valkey(version: string, work: string) {
  const archive = `valkey-${version}.tar.gz`;
  await download(
    `https://codeload.github.com/valkey-io/valkey/tar.gz/refs/tags/${version}`,
    join(work, archive),
  );
  run("tar", ["-xzf", archive], work);
  const sources = join(work, `valkey-${version}`);
  const notices: (readonly [string, string])[] = [];
  // gtest-parallel runs the tests of Valkey, and is in no binary.
  for (const dep of ["fpconv", "hdr_histogram", "jemalloc", "libvalkey", "lua"]) {
    const found = await noticesIn(join(sources, "deps", dep));
    if (found.length === 0) throw new Error(`No licence file in deps/${dep}`);
    notices.push(...found.map(([name, text]) => [`deps/${dep}/${name}`, text] as const));
  }
  for (const folder of ["src", "deps/linenoise", "deps/lua/src", "deps/fast_float"]) {
    const files = await readdir(join(sources, folder), { recursive: true });
    // In a library kept apart, every holder is named: its licence is not that of `valkey.txt`.
    const skip = folder === "src" ? isOwn : undefined;
    for (const name of files.filter((file) => /\.(c|h|cpp|hpp)$/.test(file)).sort()) {
      const found = headers(await readFile(join(sources, folder, name), "utf8"), skip);
      notices.push(...found.map((text) => [`${folder}/${name}`, text] as const));
    }
  }
  return grouped(`Licences of the code compiled into Valkey ${version}.`, notices);
}

const dockerfile = await readFile(new URL("Dockerfile", root), "utf8");
const versionOf = (image: RegExp) => {
  const version = image.exec(dockerfile)?.[1];
  if (!version) throw new Error(`No version matches ${image} in the Dockerfile`);
  return version;
};

const work = await mkdtemp(join(tmpdir(), "binary-licences-"));
try {
  await writeFile(
    new URL("docker/licenses/caddy-modules.txt", root),
    await caddy(versionOf(/^FROM caddy:([\d.]+)/m), work),
  );
  await writeFile(
    new URL("docker/licenses/valkey-deps.txt", root),
    await valkey(versionOf(/^FROM valkey\/valkey:([\d.]+)/m), work),
  );
} finally {
  await rm(work, { recursive: true, force: true });
}
