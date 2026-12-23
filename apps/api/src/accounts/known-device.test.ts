import { describe, expect, it } from "vitest";

import { deviceCookie, deviceProofOf, isKnownDevice } from "#src/accounts/known-device";

const account = { id: "11111111-1111-1111-1111-111111111111", passwordHash: "scrypt$a$b" };
const sent = (cookie: string) => ({ headers: { cookie: cookie.split(";")[0]! } });

describe("known device", () => {
  it("is known by the cookie it was given at sign-in", () => {
    expect(isKnownDevice(sent(deviceCookie({ headers: {} }, account)), account)).toBe(true);
  });

  it("is no longer known once the password changes", () => {
    const request = sent(deviceCookie({ headers: {} }, account));
    expect(isKnownDevice(request, { ...account, passwordHash: "scrypt$other" })).toBe(false);
  });

  it("is not known by a proof of another account, a made-up one, or none", () => {
    const other = {
      id: "22222222-2222-2222-2222-222222222222",
      passwordHash: account.passwordHash,
    };
    expect(isKnownDevice(sent(deviceCookie({ headers: {} }, other)), account)).toBe(false);
    expect(
      isKnownDevice({ headers: { cookie: `neithly_studio_device_${account.id}=x` } }, account),
    ).toBe(false);
    expect(isKnownDevice({ headers: {} }, account)).toBe(false);
  });

  it("holds nothing of the hash in clear and is Secure over HTTPS", () => {
    expect(deviceProofOf(account.id, account.passwordHash)).not.toContain("scrypt");
    expect(deviceCookie({ headers: { "x-forwarded-proto": "https" } }, account)).toMatch(/Secure/);
    expect(deviceCookie({ headers: {} }, account)).not.toMatch(/Secure/);
  });
});
