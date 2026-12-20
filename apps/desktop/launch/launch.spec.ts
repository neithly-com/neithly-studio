/// <reference lib="dom" />
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";

import { packagedExecutable } from "./executable";

// The application really launched, with a tool that is a few lines of Node: the window loads
// it, asks for another address when it does not answer, and keeps what is not the tool out
// (docs/test-plan.md, "The desktop application"). Against the packaged application when
// `DESKTOP_PACKAGED=1` (the CI, on each system), else against `electron .` after `pnpm build`.

let tool: Server;
let toolAddress: string;
const apps: ElectronApplication[] = [];

test.beforeAll(async () => {
  tool = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(
      `<!doctype html><title>Fake console</title><a id="out" href="https://example.com/docs" target="_blank">docs</a>`,
    );
  });
  await new Promise<void>((resolve) => tool.listen(0, "127.0.0.1", resolve));
  toolAddress = `http://127.0.0.1:${(tool.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  tool.close();
});

/** A port nothing listens on: the address of a tool that is off. */
async function closedAddress() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await new Promise((resolve) => server.close(resolve));
  return address;
}

async function launch(saved?: string, folders?: Record<string, string>) {
  const userData = mkdtempSync(join(tmpdir(), "desktop-launch-"));
  const settings = join(userData, "settings.json");
  if (saved) writeFileSync(settings, JSON.stringify({ address: saved, folders }));
  const packaged = process.env.DESKTOP_PACKAGED ? packagedExecutable() : undefined;
  const app = await electron.launch({
    executablePath: packaged,
    cwd: join(import.meta.dirname, ".."),
    args: [
      // The sandbox of Chromium needs a setuid helper that the machines of the CI do not give.
      ...(process.platform === "linux" ? ["--no-sandbox"] : []),
      `--user-data-dir=${userData}`,
      // Unpackaged, Electron is told which application to run.
      ...(packaged ? [] : ["."]),
    ],
  });
  apps.push(app);
  const page = await app.firstWindow();
  return { app, page, settings };
}

test("shows the console of the tool it was given", async () => {
  const { page } = await launch(toolAddress);
  await expect(page).toHaveTitle("Fake console");
});

test("asks for an address when the tool does not answer, then keeps the one given", async () => {
  const { page, settings } = await launch(await closedAddress());
  await expect(page.locator("#error")).toBeVisible();
  await expect(page.locator("#error")).toContainText("127.0.0.1");

  await page.locator("#address").fill("not an address");
  await page.locator("#submit").click();
  await expect(page.locator("#error")).toBeVisible();

  await page.locator("#address").fill(toolAddress);
  await page.locator("#submit").click();
  await expect(page).toHaveTitle("Fake console");
  expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual({ address: toolAddress });
});

test("opens a link to another website in the browser, not in the window", async () => {
  const { app, page } = await launch(toolAddress);
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as { opened?: string[] }).opened = opened;
    shell.openExternal = async (url: string) => void opened.push(url);
  });
  await page.locator("#out").click();
  await expect
    .poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened))
    .toEqual(["https://example.com/docs"]);
  await expect(page).toHaveTitle("Fake console");
});

test("gives the console no Node, and no power over the address", async () => {
  const { page, settings } = await launch(toolAddress);
  const seen = await page.evaluate(async () => ({
    node: [typeof require, typeof process, typeof Buffer],
    // The door exists in every page; the main process refuses any caller but the address page.
    answer: await (
      window as unknown as { desktop: { connect(a: string): Promise<{ ok: boolean }> } }
    ).desktop.connect("https://evil.example.com"),
  }));
  expect(seen.node).toEqual(["undefined", "undefined", "undefined"]);
  expect(seen.answer).toEqual({ ok: false });
  expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual({ address: toolAddress });
});

const KEY = "k".repeat(48);

/** A clone that is set up, whose `pnpm dev` writes its process id and waits. */
function localProject() {
  const folder = mkdtempSync(join(tmpdir(), "desktop-project-"));
  mkdirSync(join(folder, "node_modules"));
  mkdirSync(join(folder, "apps", "api"), { recursive: true });
  writeFileSync(join(folder, "apps", "api", ".env"), `ADMIN_API_KEY=${KEY}\n`);
  writeFileSync(join(folder, "package.json"), JSON.stringify({ scripts: { dev: "node dev.js" } }));
  writeFileSync(
    join(folder, "dev.js"),
    `require("fs").writeFileSync("dev.pid", String(process.pid)); setInterval(() => {}, 1000);`,
  );
  return { folder, pid: () => Number(readFileSync(join(folder, "dev.pid"), "utf8")) };
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

type LocalApi = {
  start(id: string): Promise<{ state: string; key: string | null } | undefined>;
  stop(id: string): Promise<{ state: string } | undefined>;
  status(id: string): Promise<{ state: string; key: string | null } | undefined>;
};
const local = (page: import("@playwright/test").Page, call: "start" | "stop" | "status") =>
  page.evaluate(
    (name) => (window as unknown as { desktop: { local: LocalApi } }).desktop.local[name]("p1"),
    call,
  );

test("starts the Local of a project, gives its key, and stops it", async () => {
  const project = localProject();
  const { page } = await launch(toolAddress, { p1: project.folder });
  const started = await local(page, "start");
  expect(started?.state).toBe("running");
  await expect.poll(() => existsSync(join(project.folder, "dev.pid"))).toBe(true);
  expect(await local(page, "status")).toMatchObject({ state: "running", key: KEY });
  const pid = project.pid();
  expect(alive(pid)).toBe(true);

  expect(await local(page, "stop")).toMatchObject({ state: "stopped" });
  await expect.poll(() => alive(pid)).toBe(false);
});

test("ends the Local it started when the application quits", async () => {
  const project = localProject();
  const { app, page } = await launch(toolAddress, { p1: project.folder });
  await local(page, "start");
  await expect.poll(() => existsSync(join(project.folder, "dev.pid"))).toBe(true);
  const pid = project.pid();
  await app.close();
  await expect.poll(() => alive(pid)).toBe(false);
});

test("lets only the console start a Local: the page of the address cannot", async () => {
  const project = localProject();
  const { page } = await launch(await closedAddress(), { p1: project.folder });
  await expect(page.locator("#error")).toBeVisible();
  expect(await local(page, "start")).toBeUndefined();
  expect(existsSync(join(project.folder, "dev.pid"))).toBe(false);
});
