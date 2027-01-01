import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { phoneOf } from "@/components/app";
import { encrypt, messageOf, newKeys, send, vapid } from "@/lib/push";
import type { News } from "@/lib/news";
import { importCatalogue } from "../scripts/import-lib";
import { ALICE, BOB, testDb } from "./helpers";

const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const un = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));
const news = (volume_id: number, more: Partial<News> = {}): News => ({ volume_id, title: "One Piece", edition_name: "Simple", number: volume_id, label: null, kind: "sorti", qc_date: "2027-01-05", qc_date_status: "confirmed", ...more });

describe("message chiffré", () => {
  // Exemple officiel, RFC 8291, annexe A.
  it("donne exactement le résultat de la norme", async () => {
    const pub = un("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
    const jwk = { kty: "EC", crv: "P-256", x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)) };
    const ec = { name: "ECDH", namedCurve: "P-256" };
    const pair = {
      publicKey: await crypto.subtle.importKey("jwk", jwk, ec, true, []),
      privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, ec, true, ["deriveBits"]),
    };
    const out = await encrypt({ p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      "When I grow up, I want to be a watermelon", pair, un("DGv6ra1nlYgDCS1FRnbzlw"));
    expect(b64(out)).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  });
  it("signe pour le bon service, avec une signature vérifiable", async () => {
    const keys = await newKeys();
    const header = await vapid("https://web.push.apple.com/abc", keys, "https://exemple.ca", 0);
    const [, head, claims, signature] = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/)!;
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toEqual({ aud: "https://web.push.apple.com", exp: 43200, sub: "https://exemple.ca" });
    const key = await crypto.subtle.importKey("raw", un(keys.public), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, un(signature!), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });
  it("distingue un envoi reçu, un appareil parti et un échec", async () => {
    const keys = await newKeys(), device = { endpoint: "https://web.push.apple.com/x", p256dh: (await newKeys()).public, auth: "BTBZMqHH6r4Tts7J_aSIgg" };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const net = vi.spyOn(globalThis, "fetch");
    for (const [status, result] of [[201, "reçu"], [410, "parti"], [500, "échec"]] as const) {
      net.mockResolvedValueOnce(new Response(null, { status }));
      expect(await send(device, {}, keys, "https://exemple.ca")).toBe(result);
    }
    net.mockRestore(); quiet.mockRestore();
  });
});

describe("texte", () => {
  it("mène au tome quand il est seul, aux alertes sinon", () => {
    expect(messageOf([news(115)])).toMatchObject({ title: "One Piece, tome 115", body: "Sorti au Québec le 5 janvier 2027", url: "/tome/115" });
    expect(messageOf([news(1), news(2), news(3), news(4)])).toMatchObject({ title: "4 nouveautés dans tes séries", url: "/alertes", body: expect.stringMatching(/tome 3\net 1 de plus$/) });
    expect(messageOf([news(23, { qc_date: "2026-12-01", qc_date_status: "month" })]).body).toBe("Prévu au Québec en décembre 2026, jour exact inconnu");
    expect(messageOf([])).toMatchObject({ url: "/alertes", tag: "bienvenue" });
  });
  it("reconnaît l'appareil, même un iPad qui se dit Mac", () => {
    expect(phoneOf("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)", 5)).toBe("iphone");
    expect(phoneOf("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe("iphone");
    expect(phoneOf("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 0)).toBe("ordi");
    expect(phoneOf("Mozilla/5.0 (Linux; Android 16)", 5)).toBe("android");
  });
});

describe("envois", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string, p?: unknown[]) => (await t.db.query<Record<string, unknown>>(sql, p)).rows;
  const DAY = "2027-01-05T15:00:00Z", NIGHT = "2027-01-05T07:00:00Z";
  const key = "B".repeat(87), auth = "a".repeat(22), endpoint = "https://fcm.googleapis.com/fcm/send/alice";
  type Sent = { user_id: string; devices: { endpoint: string }[]; items: News[] };
  const claim = async (at = DAY) => { await t.as("postgres"); return (await rows("select claim_pushes($1) as x", [at]))[0]!.x as Sent[]; };
  const save = (e = endpoint, k = key) => rows("select save_device($1, $2, $3)", [e, k, auth]);
  beforeAll(async () => {
    t = await testDb();
    await importCatalogue(t.db, { series: [{ "Série": "Bleach", "Éditeur": "Glénat", "Tomes parus en français": "3" }], isbns: [] });
    await rows("insert into source (name, kind) values ('Test', 'partner')");
    await rows(`insert into follow (user_id, edition_id) select u.id, e.id from edition e, auth.users u`);
  });
  afterAll(() => t.db.close());
  const release = async (n: number, dated = "now() + interval '1 second'") => (await t.as("postgres"), rows(`insert into release_date (volume_id, territory, source_id, released_on, confirmed, dated_at) select v.id, 'QC', s.id, (now() at time zone 'America/Toronto')::date, true, ${dated} from volume v, source s where v.number = ${n} and s.name = 'Test'`));

  it("refuse une adresse hors des services de notifications et un visiteur", async () => {
    await t.as("authenticated", ALICE);
    for (const bad of ["https://exemple.ca/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.exemple.ca/x", "https://169.254.169.254/#.push.apple.com/"]) await expect(save(bad)).rejects.toThrow(/check/);
    await expect(save(endpoint, "court")).rejects.toThrow(/check/);
    await t.as("anon");
    await expect(save()).rejects.toThrow(/permission denied/);
  });
  it("souhaite la bienvenue une fois, même la nuit, sans annoncer le passé", async () => {
    await release(1, "now() - interval '1 day'");
    await rows("update release_date set released_on = released_on - 1");
    await t.as("authenticated", ALICE); await save();
    expect(await claim(NIGHT)).toEqual([{ user_id: ALICE, items: [], devices: [expect.objectContaining({ endpoint })] }]);
    expect(await claim()).toEqual([]);
  });
  it("annonce une sortie une seule fois, le jour, à celui qui a un appareil", async () => {
    await release(2);
    expect(await claim(NIGHT)).toEqual([]);
    expect((await claim()).map((s) => [s.user_id, s.items.map((i) => Number(i.number))])).toEqual([[ALICE, [2]]]);
    expect(await claim()).toEqual([]);
    const [v] = await rows("select id from volume where number = 2");
    await rows("select retry_pushes($1, $2)", [ALICE, [v!.id]]);
    expect(await claim()).toHaveLength(1);
  });
  it("se tait si c'est déjà lu dans l'app ou si la série est coupée", async () => {
    await t.as("postgres"); await rows("delete from push_sent");
    await rows(`insert into alert_seen (user_id, seen_at) values ('${ALICE}', now() + interval '1 minute')`);
    expect(await claim()).toEqual([]);
    await rows("delete from alert_seen"); await rows("update follow set notify = false");
    expect(await claim()).toEqual([]);
    await rows("update follow set notify = true");
  });
  it("garde clés, appareils et alertes des autres hors de portée", async () => {
    await t.as("authenticated", BOB);
    for (const table of ["push_key", "push_device", "push_sent"]) await expect(rows(`select * from ${table}`)).rejects.toThrow(/permission denied/);
    for (const call of ["claim_pushes()", "push_keys()", "drop_devices('{}')", `retry_pushes('${ALICE}', '{}')`]) await expect(rows(`select ${call}`)).rejects.toThrow(/permission denied/);
    expect(await rows(`select 1 from user_alerts where user_id <> '${BOB}'`)).toEqual([]);
    await rows("select remove_device($1)", [endpoint]); // l'appareil d'Alice reste
    await t.as("postgres");
    expect(await rows("select user_id from push_device")).toEqual([{ user_id: ALICE }]);
  });
  it("donne l'appareil au dernier compte connecté, dix au plus", async () => {
    await t.as("authenticated", BOB); await save();
    for (let i = 0; i < 11; i++) await save(`https://fcm.googleapis.com/${i}`);
    await t.as("postgres");
    expect(await rows("select user_id, count(*)::int as n from push_device group by 1")).toEqual([{ user_id: BOB, n: 10 }]);
  });
  it("garde la première paire de clés", async () => {
    await rows(`select push_keys('un', '{"d":1}')`);
    expect((await rows(`select push_keys('deux', '{"d":2}') as k`))[0]!.k).toEqual({ public: "un", private: { d: 1 } });
    await t.as("authenticated", ALICE);
    expect(await rows("select push_public_key() as k")).toEqual([{ k: "un" }]);
  });
});
