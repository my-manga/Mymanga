import { newsOf, type News } from "./news";

/** Notifications Web Push, sans dépendance : WebCrypto suffit, dans Node comme dans Deno. */
export type Device = { endpoint: string; p256dh: string; auth: string };
export type Keys = { public: string; private: JsonWebKey };
export type Push = { user_id: string; devices: Device[]; items: News[] };

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)) as Bytes;
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", namedCurve: "P-256" } as const;

export async function newKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey(SIGN, true, ["sign", "verify"]);
  return { public: b64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), private: await crypto.subtle.exportKey("jwk", pair.privateKey) };
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** RFC 8291 : seul l'appareil peut lire le message. `pair` et `salt` ne se fixent que dans les tests. */
export async function encrypt(device: Pick<Device, "p256dh" | "auth">, text: string, pair?: CryptoKeyPair, salt = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const { publicKey, privateKey } = pair ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const theirs = unb64(device.p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, EC, false, []) }, privateKey, 256));
  const secret = await hkdf(unb64(device.auth), shared, join(utf8("WebPush: info\0"), theirs, ours), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, secret, utf8("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const nonce = await hkdf(salt, secret, utf8("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, join(utf8(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body); // enregistrement de 4096 octets
}

/** RFC 8292 : prouve au service de notifications que l'envoi vient de nous. */
export async function vapid(endpoint: string, keys: Keys, site: string, now = Date.now()): Promise<string> {
  const part = (o: object) => b64(utf8(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const key = await crypto.subtle.importKey("jwk", keys.private, SIGN, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(unsigned)));
  return `vapid t=${unsigned}.${b64(signature)}, k=${keys.public}`;
}

const nameOf = (n: News) => `${n.title}${n.edition_name === "Simple" ? "" : `, édition ${n.edition_name}`}, ${n.label ?? `tome ${n.number}`}`;

/** Ce que l'appareil affiche. Sans nouvelle, c'est le mot de bienvenue après l'activation. */
export function messageOf(items: News[]) {
  if (!items.length) return { title: "C'est en marche", body: "Tu recevras ici les nouveautés de tes séries.", url: "/alertes", tag: "bienvenue", count: 0 };
  if (items.length === 1) return { title: nameOf(items[0]!), body: newsOf(items[0]!), url: `/tome/${items[0]!.volume_id}`, tag: `tome-${items[0]!.volume_id}`, count: 1 };
  const shown = items.slice(0, 3).map(nameOf).join("\n");
  return { title: `${items.length} nouveautés dans tes séries`, body: items.length > 3 ? `${shown}\net ${items.length - 3} de plus` : shown, url: "/alertes", tag: "nouveautes", count: items.length };
}

/** « parti » : l'appareil a été désinstallé ou a retiré la permission. */
export async function send(device: Device, message: object, keys: Keys, site: string): Promise<"reçu" | "parti" | "échec"> {
  try {
    const res = await fetch(device.endpoint, {
      method: "POST", signal: AbortSignal.timeout(10_000), redirect: "error",
      headers: { Authorization: await vapid(device.endpoint, keys, site), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal" },
      body: await encrypt(device, JSON.stringify(message)),
    });
    if (res.ok) return "reçu";
    if (res.status === 404 || res.status === 410) return "parti";
    console.error("notification refusée", new URL(device.endpoint).host, res.status, (await res.text()).slice(0, 200));
  } catch (e) {
    console.error("notification", (e as Error).message);
  }
  return "échec";
}
