import { createServer } from "node:http";

import { ADMIN_FEATURES } from "@repo/schemas";

const LINK = "https://shop.example/access/a-secret-token";
export const DONE = { status: { en: "Link created", fr: "Lien créé" }, detail: null, copy: LINK };
export const EXTENSION = {
  extension: "neithly-com--basic-auth",
  status: { en: "No password yet", fr: "Pas encore de mot de passe" },
  detail: null,
  failed: false,
  actions: [
    {
      key: "access-link",
      name: { en: "Create a link", fr: "Créer un lien" },
      allows: [],
      keeps: [],
    },
  ],
};

interface FakeProject {
  address: string;
  /** What it answers to the action. */
  answer: "done" | "refused" | "lost";
  /** The actions it was sent. */
  sent: unknown[];
  close: () => void;
}

/** An API of a project whose one extension says something of Léa and has an action for them. */
export async function fakeProject() {
  const project: FakeProject = {
    address: "",
    answer: "done",
    sent: [],
    close: () => void server.close(),
  };
  const server = createServer((incoming, response) => {
    const json = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const url = new URL(incoming.url ?? "/", "http://project");
    if (url.pathname === "/admin/v1/meta") {
      return json(200, {
        api: "admin",
        version: 1,
        revision: 31,
        features: ADMIN_FEATURES,
        limits: { runs: 100, steps: 2000 },
        now: null,
      });
    }
    if (url.pathname === "/admin/v1/people/extensions") {
      return url.searchParams.get("id") === "lea"
        ? json(200, { person: { id: "lea", name: "Léa Morel" }, extensions: [EXTENSION] })
        : json(404, { message: "No such person" });
    }
    let body = "";
    incoming.on("data", (chunk: Buffer) => (body += chunk.toString()));
    incoming.on("end", () => {
      project.sent.push(JSON.parse(body));
      if (project.answer === "lost") return incoming.socket.destroy();
      if (project.answer === "refused") return json(409, { message: "This account is blocked" });
      return json(200, DONE);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const listening = server.address();
  if (typeof listening === "string" || listening === null) throw new Error("No port");
  project.address = `http://127.0.0.1:${listening.port}`;
  return project;
}
