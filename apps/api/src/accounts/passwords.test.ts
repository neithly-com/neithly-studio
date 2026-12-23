import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "#src/accounts/passwords";
import { clearedSessionCookie, sessionTokenOf } from "#src/accounts/session-cookie";

describe("passwords", () => {
  it("verifies the password of a hash, and no other", async () => {
    const hash = await hashPassword("correct horse");
    expect(hash).not.toContain("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("correct hors", hash)).toBe(false);
  });

  it("salts each hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("reads a password typed in another Unicode form as the same", async () => {
    const hash = await hashPassword("caf\u00e9 au lait");
    expect(await verifyPassword("cafe\u0301 au lait", hash)).toBe(true);
  });

  it("refuses a hash it cannot read", async () => {
    expect(await verifyPassword("x", "md5$abc")).toBe(false);
  });
});

describe("sessionTokenOf", () => {
  it("finds the session among the cookies", () => {
    expect(sessionTokenOf({ headers: { cookie: "a=1; neithly_studio_session=tok; b=2" } })).toBe(
      "tok",
    );
    expect(sessionTokenOf({ headers: { cookie: "neithly_studio_session=" } })).toBeUndefined();
    expect(sessionTokenOf({ headers: {} })).toBeUndefined();
  });

  it("clears the session under both names when signing out", () => {
    const OLD_cookie = "nocode_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
    expect(clearedSessionCookie({ headers: {} })).toEqual([
      "neithly_studio_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
      OLD_cookie,
    ]);
  });

  it("keeps signed in a browser holding the cookie of before the rename, the new one first", () => {
    const OLD_cookie = "nocode_session=before";
    expect(sessionTokenOf({ headers: { cookie: OLD_cookie } })).toBe("before");
    expect(
      sessionTokenOf({ headers: { cookie: `${OLD_cookie}; neithly_studio_session=now` } }),
    ).toBe("now");
  });
});
