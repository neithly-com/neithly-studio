import { describe, expect, it } from "vitest";

import { readerSaid } from "#src/lib/reader-said";

describe("readerSaid", () => {
  it("leaves out what the problem already says", () => {
    expect(readerSaid("The admin API refuses this key (HTTP 401)")).toBeUndefined();
    expect(readerSaid("The admin API is closed: no ADMIN_API_KEY in its .env")).toBeUndefined();
  });

  it("says in French what the reader said in English", () => {
    expect(readerSaid("api.boutique.example did not answer within 5 s")).toBe(
      "pas de réponse en 5 s",
    );
    expect(readerSaid("The admin API answered 502")).toBe("réponse 502");
    expect(
      readerSaid(
        "The admin API answered 302, a redirect to https://a.example/x: the platform does not follow it, give the address it redirects to",
      ),
    ).toBe(
      "redirection 302 vers https://a.example/x : l'outil ne la suit pas, donnez l'adresse vers laquelle elle mène",
    );
  });

  it("keeps only the code of a connection that failed", () => {
    expect(readerSaid("http://127.0.0.1:4100 cannot be reached: ECONNREFUSED")).toBe(
      "ECONNREFUSED",
    );
  });

  it("shows any other message as it came", () => {
    expect(readerSaid("Something else")).toBe("Something else");
  });
});
