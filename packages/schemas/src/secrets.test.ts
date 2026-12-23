import { describe, expect, it } from "vitest";

import { findSecrets } from "./secrets";

const kinds = (path: string, text: string) => findSecrets([{ path, text }]).map((f) => f.kind);

// Put together here, so that no scanner of the repository takes the example for a key.
const stripe = ["sk", "live", "a1B2c3D4e5F6g7H8"].join("_");

describe("findSecrets", () => {
  it("flags an environment file that holds a key", () => {
    expect(findSecrets([{ path: "apps/api/.env", text: "PORT=3000\nAPI_KEY=abc123\n" }])).toEqual([
      { path: "apps/api/.env", line: 2, kind: "env_file" },
    ]);
  });

  it("names a file once, though two things in it look like secrets", () => {
    const text = `STRIPE_SECRET_KEY=${stripe}\n`;
    expect(findSecrets([{ path: ".env", text }])).toEqual([
      { path: ".env", line: 1, kind: "env_file" },
    ]);
  });

  it("lets pass the files that only name the variables", () => {
    expect(kinds(".env.example", "API_KEY=abc123")).toEqual([]);
    expect(kinds("development.env", "API_KEY=\nAPP_SECRET=\n")).toEqual([]);
    expect(kinds(".env", "API_KEY=changeme\nTOKEN=<your token>\nPORT=3000")).toEqual([]);
  });

  it("flags the keys of the usual services by their format", () => {
    expect(kinds("src/a.ts", `const k = "${stripe}"`)).toEqual(["stripe_key"]);
    expect(kinds("a.txt", "AKIAIOSFODNN7EXAMPLE")).toEqual(["aws_key"]);
    expect(kinds("a.pem", "-----BEGIN OPENSSH PRIVATE KEY-----\nabc")).toEqual(["private_key"]);
    expect(kinds("a.ts", "ghp_" + "a".repeat(36))).toEqual(["github_token"]);
  });

  it("says nothing of ordinary text", () => {
    expect(kinds("README.md", "Set sk_live_xxx in the console. The key is a secret.")).toEqual([]);
    expect(kinds("pnpm-lock.yaml", "AKIAIOSFODNN7EXAMPLE")).toEqual([]);
  });
});
