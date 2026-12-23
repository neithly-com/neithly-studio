import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { adoptSettings, readSettings, writeSettings } from "#src/settings";

const folder = () => mkdtempSync(join(tmpdir(), "desktop-settings-"));

describe("settings", () => {
  it("reads back what it wrote, creating the folder", () => {
    const file = join(folder(), "app", "settings.json");
    writeSettings(file, { address: "https://tool.example.com" });
    expect(readSettings(file)).toEqual({ address: "https://tool.example.com" });
  });

  it("keeps the folders of the projects, and drops what is not a folder", () => {
    const file = join(folder(), "settings.json");
    writeFileSync(
      file,
      JSON.stringify({
        folders: { a: "/home/me/a", b: 3, c: "" },
        address: "http://localhost:8080",
      }),
    );
    expect(readSettings(file)).toEqual({
      address: "http://localhost:8080",
      folders: { a: "/home/me/a" },
    });
  });

  it("starts empty when there is no file", () => {
    expect(readSettings(join(folder(), "settings.json"))).toEqual({});
  });

  it.each([
    ["torn json", '{"address": "https://too'],
    ["not an object", "42"],
    ["an address that is not the web", '{"address": "file:///etc/passwd"}'],
    ["an address that is not text", '{"address": 12}'],
  ])("starts empty on %s", (_name, content) => {
    const file = join(folder(), "settings.json");
    writeFileSync(file, content);
    expect(readSettings(file)).toEqual({});
  });

  it("replaces the file in one piece, leaving no temporary file", () => {
    const file = join(folder(), "settings.json");
    writeSettings(file, { address: "http://localhost:8080" });
    writeSettings(file, { address: "https://tool.example.com" });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ address: "https://tool.example.com" });
    expect(() => readFileSync(`${file}.tmp`)).toThrow(/ENOENT/);
  });
});

describe("the settings of the app before the rename to Neithly Studio", () => {
  it("are taken over once, and never over those of this app", () => {
    const appData = folder();
    const file = join(appData, "Neithly Studio", "settings.json");
    const OLD_file = join(appData, "No-code platform", "settings.json");
    writeSettings(OLD_file, { address: "https://old.example.com" });
    adoptSettings(file, appData);
    expect(readSettings(file)).toEqual({ address: "https://old.example.com" });
    writeSettings(file, { address: "https://new.example.com" });
    adoptSettings(file, appData);
    expect(readSettings(file)).toEqual({ address: "https://new.example.com" });
  });
});
