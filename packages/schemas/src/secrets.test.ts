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

  it("flags a password only when its value has a digit or a sign, and is not an address", () => {
    expect(kinds("a.yml", "password: hunter2hunter2")).toEqual(["plain_secret"]);
    expect(kinds("a.yml", "password: onlylettersinhere")).toEqual([]);
    expect(kinds("a.yml", "token: https://example.test/path1")).toEqual([]);
  });

  it("says nothing of ordinary text", () => {
    expect(kinds("README.md", "Set sk_live_xxx in the console. The key is a secret.")).toEqual([]);
    expect(kinds("pnpm-lock.yaml", "AKIAIOSFODNN7EXAMPLE")).toEqual([]);
  });

  describe("the cases found in a second pass", () => {
    const url = (user: string, password: string, host: string) =>
      `postgres://${user}:${password}@${host}/app`;

    it("flags an address that holds a password for a host that is not the machine's own", () => {
      expect(
        kinds("src/db.ts", `const url = "${url("admin", "k3Pq9xW2mZ", "db.acme.io")}";`),
      ).toEqual(["url_password"]);
      expect(kinds(".env", `DATABASE_URL=${url("admin", "k3Pq9xW2mZ", "db.acme.io")}`)).toEqual([
        "env_file",
      ]);
    });

    it("lets pass the addresses of a development machine, the examples and the variables", () => {
      for (const address of [
        url("app", "app", "localhost"),
        url("app", "k3Pq9xW2mZ", "localhost"),
        url("postgres", "k3Pq9xW2mZ", "postgres"),
        url("admin", "k3Pq9xW2mZ", "db.internal"),
        url("admin", "${PASSWORD}", "db.acme.io"),
        url("user", "password", "db.acme.io"),
        url("user", "<password>", "db.acme.io"),
        url("admin", "k3Pq9xW2mZ", "db.example.com"),
      ]) {
        expect(kinds("src/db.ts", `const url = "${address}";`)).toEqual([]);
      }
    });

    it("flags a name of a secret given its value in plain text, in code and in JSON", () => {
      expect(kinds("src/mail.ts", 'const options = { password: "Zq8!vN4rT2xK" };')).toEqual([
        "plain_secret",
      ]);
      expect(kinds("config.json", '{ "apiKey": "9f3a1c77d2e84b60" }')).toEqual(["plain_secret"]);
      expect(kinds("a.ts", "const token = 'abcd1234efgh5678';")).toEqual(["plain_secret"]);
      expect(kinds("config.yaml", "  password: 1234abcd5678")).toEqual(["plain_secret"]);
      expect(kinds("config.ts", "  password: 1234abcd5678")).toEqual([]);
      expect(kinds("a.ts", 'password: "welcome1",')).toEqual(["plain_secret"]);
      expect(kinds("a.ts", 'clientSecret: "Zq8!vN4rT2xK",')).toEqual(["plain_secret"]);
    });

    it("lets pass what only looks like one", () => {
      for (const line of [
        "password: z.string().min(8),",
        'password: process.env.MAIL_PASSWORD ?? "x1234567",',
        'type: "password",',
        'password: "your-password-1",',
        'secret: "changeme123",',
        'label: "Mot de passe",',
        'tokenType: "bearer",',
        'csrfToken: "x-csrf-token-2",',
        'accessToken: "tokens/2",',
        'token: "token-v2",',
        'tokenSetAt: "2026-11-15T09:05:00.000Z",',
        'password: "password_confirmation",',
        'const apiKey = "${API_KEY}";',
        'token: "https://example.test/t1",',
      ]) {
        expect(kinds("src/a.ts", line)).toEqual([]);
      }
    });

    it("looks for none in the tests, the compose files, the docs and the texts of the interface", () => {
      const line = 'password: "Zq8!vN4rT2xK",';
      for (const path of [
        "src/a.test.ts",
        "apps/api/tests/a.ts",
        "docker/compose.yaml",
        "README.md",
        "src/locales/en/a.json",
        "e2e/a.spec.ts",
      ]) {
        expect(kinds(path, line)).toEqual([]);
      }
    });

    it("flags a JWT, and not a text that starts alike", () => {
      const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0NTYifQ", "abcdEFGH1234ijkl"].join(".");
      expect(kinds("src/a.ts", `const t = "${jwt}";`)).toEqual(["jwt"]);
      expect(kinds("src/a.ts", "const t = 'eyJ.eyJ.x';")).toEqual([]);
    });
  });
});
