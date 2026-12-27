import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  bootstrapSql,
  parsePasswd,
  pgHba,
  services,
  siteAddress,
  valkeyAcl,
  valkeyConfig,
} from "#src/config";
import type { Secrets } from "#src/secrets";

const secrets: Secrets = {
  appRwPassword: "1".repeat(48),
  valkeyPassword: "2".repeat(48),
  environmentKeysSecret: "3".repeat(64),
  executorSecret: "4".repeat(64),
  executorDatabasePassword: "5".repeat(48),
  executorValkeyPassword: "6".repeat(48),
};

const users = {
  postgres: { uid: 999, gid: 999, home: "/var/lib/postgresql" },
  valkey: { uid: 1102, gid: 1102, home: "/nonexistent" },
  tool: { uid: 1100, gid: 1100, home: "/nonexistent" },
  caddy: { uid: 1101, gid: 1101, home: "/nonexistent" },
};

function service(name: string, env: NodeJS.ProcessEnv = {}) {
  const found = services({ secrets, env, users }).find((one) => one.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

describe("parsePasswd", () => {
  it("reads the users of /etc/passwd", () => {
    const users = parsePasswd(
      "root:x:0:0:root:/root:/bin/bash\npostgres:x:999:999::/var/lib/postgresql:/bin/bash\n\n",
    );
    expect(users.get("postgres")).toEqual({ uid: 999, gid: 999, home: "/var/lib/postgresql" });
    expect(users.get("root")?.uid).toBe(0);
    expect(users.size).toBe(2);
  });
});

describe("Postgres", () => {
  it("lets the superuser in from its own system user only, every other role with a password", () => {
    const rules = pgHba()
      .split("\n")
      .filter((line) => line && !line.startsWith("#"));
    expect(rules).toEqual(["local all postgres peer", "host all all 127.0.0.1/32 scram-sha-256"]);
  });

  it("sets the role and the database again at each start, the password out of any command line", () => {
    const sql = bootstrapSql(secrets);
    expect(sql).toContain(`\\set password '${secrets.appRwPassword}'`);
    expect(sql).toContain("PASSWORD :'password'");
    expect(sql).toContain("NOSUPERUSER NOCREATEDB NOCREATEROLE");
    expect(sql).toContain("REVOKE ALL ON DATABASE neithly_studio FROM PUBLIC");
    expect(sql).toContain("REVOKE ALL ON DATABASE postgres FROM PUBLIC");
    // The executor makes the roles and databases of Dev, with a role of its own.
    expect(sql).toContain(`\\set executor_password '${secrets.executorDatabasePassword}'`);
    expect(sql).toContain(
      "ALTER ROLE neithly_studio_executor WITH LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD :'executor_password'",
    );
    expect(sql).toContain("GRANT CONNECT ON DATABASE postgres TO neithly_studio_executor");
    // Made only when missing.
    expect(sql).toMatch(
      /SELECT 'CREATE DATABASE neithly_studio OWNER app_rw' WHERE NOT EXISTS .*\\gexec/,
    );

    const postgres = service("postgres");
    expect(postgres.args.join(" ")).not.toContain(secrets.appRwPassword);
    expect(postgres.args).toContain("listen_addresses=127.0.0.1");
    expect(postgres.user).toEqual(users.postgres);
    expect(postgres.stopSignal).toBe("SIGINT");
  });

  // A row refused in the database of a project wrote its values in the log of the tool (test of
  // 2026-12-13).
  it("logs an error without its statement nor its detail, which hold the data of the projects", () => {
    const { args } = service("postgres");
    expect(args).toContain("log_error_verbosity=terse");
    expect(args).toContain("log_min_error_statement=panic");
  });

  // Every application of a Dev holds 2 to 16 connections: at the default of 100, 30 of them left
  // the others, and the migrations, without a slot.
  it("allows enough connections for thirty applications of Dev at their peak", () => {
    const { args } = service("postgres");
    expect(args).toContain("max_connections=400");
  });
});

describe("Valkey", () => {
  const hash = createHash("sha256").update(secrets.valkeyPassword).digest("hex");
  const executorHash = createHash("sha256").update(secrets.executorValkeyPassword).digest("hex");
  const passwords = { api: secrets.valkeyPassword, executor: secrets.executorValkeyPassword };
  const executorLine =
    `user executor on #${executorHash} ~p_* ~m_* resetchannels -@all ` +
    "+acl|setuser +acl|deluser +acl|save +acl|users +scan +unlink +ping";

  it("listens on this machine only, every write logged", () => {
    const config = valkeyConfig();
    expect(config).toContain("bind 127.0.0.1\n");
    expect(config).toContain("appendonly yes\n");
    expect(config).toContain('save ""\n');
    expect(config).toContain("aclfile /data/valkey/users.acl\n");
  });

  it("has no default user, the API's and the executor's by a hash of their passwords", () => {
    const acl = valkeyAcl(undefined, passwords);
    expect(acl).toBe(
      `user default off resetpass -@all\nuser neithly_studio on #${hash} ~* &* +@all\n${executorLine}\n`,
    );
    expect(acl).not.toContain(secrets.valkeyPassword);
    expect(acl).not.toContain(secrets.executorValkeyPassword);
  });

  it("keeps the other users, and sets its own again", () => {
    const existing = [
      "user default on nopass ~* &* +@all",
      "user neithly_studio on #old ~* &* +@all",
      "user executor on #old ~* +@all",
      "user p_0f8b3c1e on #abc ~p_0f8b3c1e:* resetchannels -@all +@read",
      "",
    ].join("\n");
    expect(valkeyAcl(existing, passwords).split("\n")).toEqual([
      "user default off resetpass -@all",
      `user neithly_studio on #${hash} ~* &* +@all`,
      executorLine,
      "user p_0f8b3c1e on #abc ~p_0f8b3c1e:* resetchannels -@all +@read",
      "",
    ]);
  });
});

describe("services", () => {
  it("start in order: Postgres and Valkey first", () => {
    expect(services({ secrets, env: {}, users }).map((one) => one.name)).toEqual([
      "postgres",
      "valkey",
      "executor",
      "api",
      "caddy",
    ]);
  });

  it("give the API its database, Valkey and its secrets, on this machine", () => {
    const { env, user } = service("api");
    expect(user).toEqual(users.tool);
    expect(env).toMatchObject({
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: "3000",
      DATABASE_URL: `postgres://app_rw:${secrets.appRwPassword}@127.0.0.1:5432/neithly_studio`,
      VALKEY_URL: `redis://neithly_studio:${secrets.valkeyPassword}@127.0.0.1:6379/0`,
      ENVIRONMENT_KEYS_SECRET: secrets.environmentKeysSecret,
      EXECUTOR_URL: "http://127.0.0.1:3200",
      EXTENSIONS_DIR: "/data/extensions",
      EXECUTOR_SECRET: secrets.executorSecret,
    });
  });

  it("give the executor its secret and its own role and user, no password of the API", () => {
    const { env, user } = service("executor");
    // Root: it makes the users of the projects.
    expect(user).toBeUndefined();
    expect(env).toMatchObject({
      HOST: "127.0.0.1",
      PORT: "3200",
      WORKSPACES_DIR: "/data/workspaces",
      TOOLCHAINS_DIR: "/data/toolchains",
      EXTENSIONS_DIR: "/data/extensions",
      EXECUTOR_SECRET: secrets.executorSecret,
      DEV_DATABASE_URL: `postgres://neithly_studio_executor:${secrets.executorDatabasePassword}@127.0.0.1:5432/postgres`,
      DEV_VALKEY_URL: `redis://executor:${secrets.executorValkeyPassword}@127.0.0.1:6379`,
    });
    const values = Object.values(env).join(" ");
    expect(values).not.toContain(secrets.appRwPassword);
    expect(values).not.toContain(secrets.valkeyPassword);
    expect(values).not.toContain(secrets.environmentKeysSecret);
  });

  it("give Caddy no secret at all, and no admin endpoint", () => {
    const { env, user } = service("caddy", { SITE_ADDRESS: "outil.example.com" });
    expect(user).toEqual(users.caddy);
    expect(env).toMatchObject({
      SITE_ADDRESS: "outil.example.com",
      API_UPSTREAM: "127.0.0.1:3000",
      CADDY_ADMIN: "off",
      XDG_DATA_HOME: "/data/caddy/data",
    });
    const values = Object.values(env).join(" ");
    for (const secret of Object.values(secrets)) expect(values).not.toContain(secret);
  });

  it("pass nothing of the container but what each one needs", () => {
    const env = { PATH: "/bin", SITE_ADDRESS: "", SECRET_OF_HOST: "x", LOG_LEVEL: "debug" };
    for (const one of services({ secrets, env, users })) {
      expect(one.env.SECRET_OF_HOST).toBeUndefined();
      expect(one.env.PATH).toBe("/bin");
    }
    expect(service("api", env).env.LOG_LEVEL).toBe("debug");
    expect(service("caddy", env).env.LOG_LEVEL).toBeUndefined();
  });

  it("let the container set the registry (ADR 0089) and a store per project (ADR 0095)", () => {
    const env = { NPM_REGISTRY: "https://npm.example.com", SHARED_PACKAGES: "off" };
    expect(service("executor", env).env).toMatchObject(env);
    for (const name of Object.keys(env)) {
      expect(service("api", env).env[name]).toBeUndefined();
      expect(service("executor").env[name]).toBeUndefined();
    }
  });

  it("serve plain http on port 80 without SITE_ADDRESS, and answer under the names it is given", () => {
    expect(siteAddress({})).toBe(":80");
    expect(siteAddress({ SITE_ADDRESS: "  " })).toBe(":80");
    expect(service("api").env.ALLOWED_HOSTS).toBe(":80");
    expect(
      service("api", {
        SITE_ADDRESS: "outil.example.com",
        ALLOWED_HOSTS: "neithly-studio.tail1234.ts.net",
      }).env.ALLOWED_HOSTS,
    ).toBe("outil.example.com,neithly-studio.tail1234.ts.net");
    expect(service("api", { ENVIRONMENT_ADDRESSES: "public" }).env.ENVIRONMENT_ADDRESSES).toBe(
      "public",
    );
  });

  it("give the API the updater and its secret, to it alone (ADR 0046)", () => {
    const updater = {
      UPDATER_URL: "http://neithly-studio-updater:3300",
      UPDATER_SECRET: "a".repeat(20),
    };
    expect(service("api", updater).env).toMatchObject(updater);
    expect(service("api").env).not.toHaveProperty("UPDATER_SECRET");
    expect(service("executor", updater).env).not.toHaveProperty("UPDATER_SECRET");
  });

  it("give the API what the image is, and the settings of its check, to it alone", () => {
    const image = {
      TOOL_VERSION: "v2026.12.20",
      TOOL_COMMIT: "a".repeat(40),
      TOOL_CHANNEL: "main",
      UPDATE_CHECK: "off",
      UPDATE_CHANNEL: "staging",
    };
    expect(service("api", image).env).toMatchObject(image);
    expect(service("api").env).not.toHaveProperty("TOOL_COMMIT");
    expect(service("executor", image).env).not.toHaveProperty("TOOL_COMMIT");
  });
});

describe("an instance made before the rename to Neithly Studio", () => {
  it("renames its database and the executor's role before making any, only where needed", () => {
    const sql = bootstrapSql(secrets);
    const OLD_rename = "ALTER DATABASE nocode RENAME TO neithly_studio";
    const OLD_role = "ALTER ROLE nocode_executor RENAME TO neithly_studio_executor";
    expect(sql.indexOf(OLD_rename)).toBeGreaterThan(-1);
    expect(sql.indexOf(OLD_rename)).toBeLessThan(sql.indexOf("CREATE DATABASE"));
    expect(sql.indexOf(OLD_role)).toBeLessThan(sql.indexOf("CREATE ROLE neithly_studio_executor"));
    const OLD_guard = "WHERE datname = 'nocode') AND NOT EXISTS";
    expect(sql).toContain(OLD_guard);
    const OLD_decoy = "CREATE DATABASE nocode ALLOW_CONNECTIONS false";
    expect(sql.indexOf(OLD_decoy)).toBeGreaterThan(sql.indexOf(OLD_rename));
  });

  it("drops the Valkey user of the old name, and keeps those of the projects", () => {
    const OLD_line = "user nocode on #old ~* &* +@all";
    const acl = valkeyAcl(`${OLD_line}\nuser p_shop on #x ~p_shop:* +@all\n`, {
      api: "a",
      executor: "e",
    });
    expect(acl).not.toContain(OLD_line);
    expect(acl).toContain("user p_shop on #x");
  });
});
