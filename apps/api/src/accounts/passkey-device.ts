import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

// A software authenticator for the tests of the passkeys: what a phone or a security key does on
// `navigator.credentials.create` and `.get`, made by hand, with an ES256 key and no attestation.
// The API checks its answers with the real library, so the signatures are real ones.

function head(major: number, length: number) {
  if (length < 24) return Buffer.from([(major << 5) | length]);
  if (length < 256) return Buffer.from([(major << 5) | 24, length]);
  return Buffer.from([(major << 5) | 25, length >> 8, length & 255]);
}

/** The few CBOR values a COSE key and an attestation hold. */
function cbor(value: number | string | Buffer | Map<number | string, unknown>): Buffer {
  if (typeof value === "number") {
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === "string") {
    return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  }
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  const parts: Buffer[] = [head(5, value.size)];
  for (const [key, item] of value) {
    parts.push(cbor(key), cbor(item as never));
  }
  return Buffer.concat(parts);
}

const sha256 = (data: Buffer | string): Buffer<ArrayBuffer> =>
  Buffer.from(createHash("sha256").update(data).digest());

export class PasskeyDevice {
  readonly credentialId = randomBytes(32);
  counter = 0;
  private readonly keys = generateKeyPairSync("ec", { namedCurve: "P-256" });

  constructor(private readonly userHandle?: string) {}

  private clientData(type: string, challenge: string, origin: string) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  /** The answer of `navigator.credentials.create` to the options the API sent. */
  create(options: { challenge: string; rp: { id?: string } }, origin: string) {
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    const cose = new Map<number, unknown>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(jwk.x!, "base64url")],
      [-3, Buffer.from(jwk.y!, "base64url")],
    ]);
    const length = Buffer.alloc(2);
    length.writeUInt16BE(this.credentialId.length);
    const authData = Buffer.concat([
      sha256(options.rp.id ?? new URL(origin).hostname),
      Buffer.from([0x45]), // present, verified, with a credential
      Buffer.alloc(4),
      Buffer.alloc(16), // the model of the authenticator: unknown
      length,
      this.credentialId,
      cbor(cose),
    ]);
    const attestation = new Map<string, unknown>([
      ["fmt", "none"],
      ["attStmt", new Map()],
      ["authData", authData],
    ]);
    return {
      id: this.credentialId.toString("base64url"),
      rawId: this.credentialId.toString("base64url"),
      type: "public-key",
      response: {
        clientDataJSON: this.clientData("webauthn.create", options.challenge, origin).toString(
          "base64url",
        ),
        attestationObject: cbor(attestation as never).toString("base64url"),
        transports: ["internal"],
      },
      clientExtensionResults: {},
    };
  }

  /** The answer of `navigator.credentials.get`; a counter that goes back is a copied key. */
  get(options: { challenge: string; rpId?: string }, origin: string, counter = ++this.counter) {
    const authData = Buffer.concat([
      sha256(options.rpId ?? new URL(origin).hostname),
      Buffer.from([0x05]),
      Buffer.from([counter >>> 24, (counter >>> 16) & 255, (counter >>> 8) & 255, counter & 255]),
    ]);
    const clientData = this.clientData("webauthn.get", options.challenge, origin);
    const signature = sign(
      "sha256",
      Buffer.concat([authData, sha256(clientData)]),
      this.keys.privateKey,
    );
    return {
      id: this.credentialId.toString("base64url"),
      rawId: this.credentialId.toString("base64url"),
      type: "public-key",
      response: {
        clientDataJSON: clientData.toString("base64url"),
        authenticatorData: authData.toString("base64url"),
        signature: signature.toString("base64url"),
        ...(this.userHandle ? { userHandle: this.userHandle } : {}),
      },
      clientExtensionResults: {},
    };
  }
}
