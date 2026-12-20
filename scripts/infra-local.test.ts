import { describe, expect, it } from "vitest";

import { binariesPackage, binariesVersion, postgresVersion, readEnv } from "#scripts/infra-local";

describe("postgresVersion", () => {
  it("reads the version of Postgres that the image of docker/postgres runs", () => {
    expect(postgresVersion("# A comment\nFROM postgres:18.6\nCOPY init/ /x/\n")).toBe("18.6");
    expect(() => postgresVersion("FROM alpine:3\n")).toThrow(/no version/);
  });
});

describe("binariesPackage", () => {
  it("names the package of the binaries of the machine, and none for another", () => {
    expect(binariesPackage("linux", "x64")).toBe("@embedded-postgres/linux-x64");
    expect(binariesPackage("darwin", "arm64")).toBe("@embedded-postgres/darwin-arm64");
    expect(binariesPackage("win32", "x64")).toBe("@embedded-postgres/windows-x64");
    expect(binariesPackage("aix", "ppc64")).toBeUndefined();
  });
});

describe("binariesVersion", () => {
  it("takes the last build of the version of Postgres asked, never another", () => {
    const versions = ["18.4.0-beta.17", "18.6.0-beta.18", "18.6.0-beta.19", "18.7.0-beta.19"];
    expect(binariesVersion(versions, "18.6")).toBe("18.6.0-beta.19");
    expect(binariesVersion(versions, "18.5")).toBeUndefined();
    expect(binariesVersion(["18.0.0-beta.15"], "18")).toBe("18.0.0-beta.15");
  });
});

describe("readEnv", () => {
  it("reads the variables of a .env file, comments and blank lines aside", () => {
    expect(readEnv("# Postgres\nPOSTGRES_PASSWORD=secret\r\n\nAPP_DB=app\n")).toEqual({
      POSTGRES_PASSWORD: "secret",
      APP_DB: "app",
    });
  });
});
