import { describe, expect, it } from "vitest";

import { indexProject, readFile, serviceProblemsOf } from "./index";

const CONTROLLER = "apps/api/src/clients/clients.controller.ts";
const MAILER = "apps/api/src/mail/mailer.service.ts";

const controller = (
  inside: string,
  mailerImport = '"#src/mail/mailer.service"',
) => `import { Body, Controller, Post } from "@nestjs/common";
import { clientsTable, type Db } from "@repo/db";
import { Mailer } from ${mailerImport};

@Controller("clients")
export class ClientsController {
  constructor(
    private readonly db: Db,
    private readonly mailer: Mailer,
  ) {}

  @Post()
  async add(@Body() body: { name: string }) {
    await this.db.transaction(async (tx) => {
${inside}
    });
    return { ok: true };
  }
}
`;

const MAIL = `export class Mailer {
  async send(to: string) {
    await fetch("https://mail.example.com/send", { method: "POST", body: to });
  }

  async render(to: string) {
    return \`Hello \${to}\`;
  }

  async relay(to: string) {
    return this.send(to);
  }
}
`;

const codes = (files: { path: string; text: string }[]) =>
  indexProject(files)
    .problems.filter((problem) => problem.code === "http-in-transaction")
    .map((problem) => problem.path);

describe("a service that calls over HTTP, called in a transaction of a route", () => {
  const insert = "      await tx.insert(clientsTable).values({ name: body.name });";

  it("is flagged where the route calls it", () => {
    const files = [
      { path: CONTROLLER, text: controller(`${insert}\n      await this.mailer.send(body.name);`) },
      { path: MAILER, text: MAIL },
    ];
    expect(codes(files)).toEqual([CONTROLLER]);
    const sentence = JSON.stringify(indexProject(files).problems);
    expect(sentence).toContain("add: Mailer.send");
  });

  it("is not flagged when the method does not call over HTTP itself", () => {
    const files = [
      {
        path: CONTROLLER,
        text: controller(`${insert}\n      await this.mailer.render(body.name);`),
      },
      { path: MAILER, text: MAIL },
    ];
    expect(codes(files)).toEqual([]);
  });

  it("is flagged when the method calls another of its class that calls over HTTP (#2029)", () => {
    const files = [
      {
        path: CONTROLLER,
        text: controller(`${insert}\n      await this.mailer.relay(body.name);`),
      },
      { path: MAILER, text: MAIL },
    ];
    expect(codes(files)).toEqual([CONTROLLER]);
    expect(JSON.stringify(indexProject(files).problems)).toContain("add: Mailer.relay");
  });

  it("follows a chain of methods up to a bound, and survives a cycle", () => {
    const chain = (length: number) =>
      `export class Mailer {
  async m0(to: string) {
    await fetch("https://mail.example.com", { method: "POST", body: to });
  }
${Array.from({ length }, (_, k) => `  async m${k + 1}(to: string) {\n    return this.m${k}(to);\n  }`).join("\n")}
}
`;
    const call = (method: string) => [
      {
        path: CONTROLLER,
        text: controller(`${insert}\n      await this.mailer.${method}(body.name);`),
      },
    ];
    expect(codes([...call("m4"), { path: MAILER, text: chain(4) }])).toEqual([CONTROLLER]);
    // Past the bound it says nothing, rather than reading a whole project for one warning.
    expect(codes([...call("m9"), { path: MAILER, text: chain(9) }])).toEqual([]);
    const cycle = `export class Mailer {
  async a(to: string) { return this.b(to); }
  async b(to: string) { return this.a(to); }
}
`;
    expect(codes([...call("a"), { path: MAILER, text: cycle }])).toEqual([]);
  });

  it("does not follow a call to a method of another class", () => {
    const other = `export class Mailer {
  constructor(private readonly gateway: Gateway) {}
  async relay(to: string) { return this.gateway.send(to); }
}
`;
    expect(
      codes([
        {
          path: CONTROLLER,
          text: controller(`${insert}\n      await this.mailer.relay(body.name);`),
        },
        { path: MAILER, text: other },
      ]),
    ).toEqual([]);
  });

  it("is flagged for a class imported under another name (#2029)", () => {
    const text = controller(`${insert}\n      await this.mailer.send(body.name);`)
      .replace("import { Mailer } from", "import { Mailer as PostOffice } from")
      .replace("private readonly mailer: Mailer,", "private readonly mailer: PostOffice,");
    expect(
      codes([
        { path: CONTROLLER, text },
        { path: MAILER, text: MAIL },
      ]),
    ).toEqual([CONTROLLER]);
  });

  it("is not flagged outside of the transaction", () => {
    const text = controller(insert).replace(
      "    return { ok: true };",
      "    await this.mailer.send(body.name);\n    return { ok: true };",
    );
    expect(
      codes([
        { path: CONTROLLER, text },
        { path: MAILER, text: MAIL },
      ]),
    ).toEqual([]);
  });

  it("says nothing when the service file is not in the project", () => {
    const text = controller(`${insert}\n      await this.mailer.send(body.name);`);
    expect(codes([{ path: CONTROLLER, text }])).toEqual([]);
  });
});

describe("the warnings for one controller, from the services it is given", () => {
  const insert = "      await tx.insert(clientsTable).values({ name: body.name });";
  const text = controller(`${insert}\n      await this.mailer.send(body.name);`);

  it("says it for the controller read alone, the services being those of the drafts", () => {
    const problems = serviceProblemsOf(readFile(CONTROLLER, text), [readFile(MAILER, MAIL)]);
    expect(problems.map((problem) => [problem.code, problem.path])).toEqual([
      ["http-in-transaction", CONTROLLER],
    ]);
  });

  it("says nothing while the service is not among those read", () => {
    expect(serviceProblemsOf(readFile(CONTROLLER, text), [])).toEqual([]);
  });
});
