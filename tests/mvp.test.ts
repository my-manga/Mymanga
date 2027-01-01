import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { affiliateId, amazonTag, amazonUrl, buyUrl } from "@/lib/buy";
import { alertConfig, alertsReady, missingSettings, sendAlerts, type DueAlert } from "@/lib/alerts";
import { collectionToCsv, matchEditions, parseCollection } from "@/lib/collection-csv";
import { readCsv } from "@/lib/csv";
import { matchVolumes, volumeNumber, type BnfRecord } from "../scripts/bnf-lib";
import { importCatalogue } from "../scripts/import-lib";
import { ALICE, BOB, testDb } from "./helpers";

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe("CSV de collection", () => {
  const shelf = { edition_id: 1, title: "L'Attaque, \"spécial\"", edition_name: "Simple", publisher: "Pika", status: "ongoing", numbers: range(1, 10), owned: [1, 2, 3, 5], upcoming: [10], read: [1, 2], ordered: [9] };
  it("se réimporte tel quel", () => {
    const csv = collectionToCsv([shelf]);
    expect(csv).toContain('"1 à 3, 5"');
    expect(csv.trimEnd().split(/\r?\n/).at(-1)).toMatch(/,"?1(, | à )2"?,,,,,$/);
    expect(csv).toContain("4, 6 à 8"); // ni le tome à venir ni le tome commandé ne manquent
    const { entries, problems } = parseCollection(csv);
    expect(problems).toEqual([]);
    expect(entries[0]!.ranges).toEqual([{ from: 1, to: 3 }, { from: 5, to: 5 }]);
  });
  it("sort les envies, les prêts et les notes, même d'une série non suivie", () => {
    const at = (id: number, title: string) => ({ id, name: "Simple", publisher: { name: "Kana" }, series: { title } });
    const csv = collectionToCsv([shelf], [], [
      { kind: "wish", text: "", number: 7, label: null, edition: at(1, shelf.title) }, { kind: "wish", text: "", number: 4, label: null, edition: at(1, shelf.title) },
      { kind: "loan", text: "prêté à Marc le 2026-12-01", number: 2, label: null, edition: at(1, shelf.title) }, { kind: "rating", text: "4 sur 5", number: 1, label: null, edition: at(1, shelf.title) },
      { kind: "wish", text: "", number: null, label: "=1+1", edition: at(2, "Nana") }]);
    expect(csv).toContain(',"4, 7",,2 (prêté à Marc le 2026-12-01),1 (4 sur 5)');
    expect(csv).toContain("Nana,Kana,Simple,,,,,'=1+1,,,");
    expect(parseCollection(csv).entries).toHaveLength(1);
  });
  it("lit le point-virgule d'Excel et signale les lignes fautives", () => {
    const { entries, problems } = parseCollection("Série;Tomes possédés\nNaruto;1 à 3, 5\nBleach;beaucoup\nAkira;\n");
    expect(entries.map((e) => [e.slug, e.ranges.length])).toEqual([["naruto", 2]]);
    expect(problems).toHaveLength(1);
    expect(() => parseCollection("Titre,Nombre\nx,1")).toThrow(/Série/);
  });
  it("ne devine pas une édition ambiguë", () => {
    const cat = [1, 2].map((id) => ({ id, name: "Simple", publisher: { name: id === 1 ? "Kana" : "Autre" }, series: { slug: "naruto" } }));
    const at = (text: string) => matchEditions(parseCollection(text).entries, cat);
    expect(at("Série,Tomes possédés\nNaruto,1")).toMatchObject({ items: [], problems: [expect.stringContaining("plusieurs")] });
    expect(at("Série,Éditeur,Tomes possédés\nNaruto,Kana,1").items).toEqual([{ edition: 1, from: 1, to: 1 }]);
    const gto = [["de 2001", 5], ["de 2017", 6]].map(([name, id]) => ({ id: id as number, name: name as string, publisher: { name: "Pika" }, series: { slug: "gto" } }));
    expect(matchEditions(parseCollection("Série,Tomes possédés\nGTO,1").entries, gto).problems[0]).toContain("de 2001 ou de 2017");
    expect(matchEditions(parseCollection("Série,Tomes possédés\nGTO,1").entries, gto.slice(1)).items).toEqual([{ edition: 6, from: 1, to: 1 }]);
    expect(matchEditions(parseCollection('Série,Édition,Tomes possédés\nGTO,"de 2001",1').entries, gto).items[0]!.edition).toBe(5);
    expect(at("Série,Tomes possédés\nInconnu,1").problems[0]).toContain("absente");
  });
});

describe("ISBN de la BnF", () => {
  const rec = (setId: string | null, number: number | null, isbn: string, more: Partial<BnfRecord> = {}): BnfRecord =>
    ({ setId, setTitle: "Naruto", number, isbns: [isbn], publisher: "kana", price: 6.85, height: "18 cm", year: 2010, listed: null, french: true, ...more });
  const main = range(1, 6).map((n) => rec("A", n, `main${n}`));

  it("lit les numéros sans confondre les regroupements", () => {
    expect(["110", "tome 110", "Tome [105]", "T.22", "0", "21-22", "VII", undefined].map(volumeNumber)).toEqual([110, 110, 105, 22, 0, null, null, null]);
  });
  it("choisit la bonne édition et complète les tomes récents", () => {
    const { isbns } = matchVolumes("Naruto", range(1, 8), [...main, rec("A", 3, "reimpression"), rec("B", 1, "hokage"),
      rec(null, 7, "recent"), rec(null, 8, "deluxe", { price: 14.9 }), rec(null, 2, "autre2"), rec("A", 5, "jp", { french: false }), rec("C", 4, "roman", { setTitle: "Naruto roman" })]);
    expect(Object.fromEntries(isbns)).toEqual({ main1: 1, main2: 2, main3: 3, main4: 4, main5: 5, main6: 6, reimpression: 3, recent: 7 });
  });
  it("s'abstient dans le doute", () => {
    expect(matchVolumes("Naruto", range(1, 6), [...main, ...range(1, 6).map((n) => rec("B", n, `b${n}`))]).note).toMatch(/semblables/);
    expect(matchVolumes("Naruto", range(1, 72), main).note).toMatch(/trop peu/);
    expect(matchVolumes("Naruto", range(1, 6), []).isbns.size).toBe(0);
    expect(matchVolumes("Naruto", range(1, 6), [...main, rec("A", 6, "main1")]).isbns.has("main1")).toBe(false);
    expect(matchVolumes("Naruto", range(1, 7), [...main, rec(null, 7, "x"), rec(null, 7, "y")]).isbns.size).toBe(6);
  });
});

describe("base de données du MVP", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
  const day = (n: number) => { const d = new Date(Date.now() + n * 864e5); return d.toLocaleDateString("en-CA", { timeZone: "America/Toronto" }); };
  beforeAll(async () => {
    t = await testDb();
    await importCatalogue(t.db, {
      series: readCsv("Série,Éditeur,Tomes parus en français\nBleach,Glénat,9", []),
      volumes: readCsv(`Série,Éditeur,Tome,Sortie France,Sortie Québec\nBleach,Glénat,5,,${day(0)}\nBleach,Glénat,6,,${day(-3)}\nBleach,Glénat,7,,${day(20)}\nBleach,Glénat,8,,${day(0).slice(0, 7)}\nBleach,Glénat,4,,${day(-200)}`, []),
    });
  });
  afterAll(() => t.db.close());
  const asUser = async (uid: string, job: () => Promise<unknown>) => { await t.as("authenticated", uid); try { return await job(); } finally { await t.as("postgres"); } };
  const due = async () => (await rows("select email, items from due_alerts()")).map((r) => [r.email, (r.items as { number: number }[]).map((i) => i.number)]);

  it("importe une collection sans doublon et suit la série", async () => {
    const items = JSON.stringify([{ edition: 1, from: 1, to: 3 }, { edition: 1, from: 3, to: 3 }]);
    await asUser(ALICE, async () => {
      expect(await rows(`select import_owned('${items}') n`)).toEqual([{ n: 3 }]);
      expect(await rows(`select import_owned('${items}') n`)).toEqual([{ n: 0 }]);
      expect(await rows("select cardinality(owned) n from my_shelf")).toEqual([{ n: 3 }]);
      expect((await rows("select number::int n, upcoming u from my_releases order by 1")).map((r) => [r.n, r.u])).toEqual([[5, false], [6, false], [7, true], [8, true]]);
    });
  });
  it("n'alerte qu'après un oui, pour les sorties précises depuis ce oui, une seule fois", async () => {
    expect(await due()).toEqual([]);
    await asUser(ALICE, () => rows("select set_alerts(true)"));
    expect(await due()).toEqual([["alice@example.com", [5]]]); // ni le 6 (avant le oui), ni le 7 (futur), ni le 8 (au mois près)
    await rows("update alert_setting set consented_at = now() - interval '10 days'");
    expect(await due()).toEqual([["alice@example.com", [5, 6]]]);
    await rows("update release_date r set released_on = (r.released_on - interval '1 month')::date from volume v where v.id = r.volume_id and v.number = 8");
    await rows("update alert_setting set consented_at = now() - interval '40 days'");
    expect(await due()).toEqual([["alice@example.com", [5, 6, 8]]]); // le mois du 8 est fini
    await rows("update release_date r set released_on = (r.released_on + interval '1 month')::date from volume v where v.id = r.volume_id and v.number = 8");
    await rows(`select mark_alerts_sent('${ALICE}', array(select id from volume where number in (5, 6)))`);
    expect(await due()).toEqual([]);
    await rows("delete from alert_sent");
    await t.as("anon");
    await expect(rows("select * from due_alerts()")).rejects.toThrow(/permission denied/);
    await t.as("postgres");
    const token = (await rows("select token from alert_setting"))[0]!.token;
    await t.as("anon");
    await rows(`select unsubscribe_alerts('${token}')`);
    await t.as("postgres");
    expect(await due()).toEqual([]);
  });
  it("choisit l'ISBN à vendre : saisi à la main, puis récent, puis le moins cher", async () => {
    await rows(`insert into source (name, kind) values ('BnF', 'feed')`);
    await rows(`insert into volume_isbn (isbn13, volume_id, source_id, published_year, list_price_eur)
      select x.i, v.id, s.id, x.y, x.p from (values (1, '9782723442275', 2003, 6.5), (1, '9782344041420', 2020, 6.9), (1, '9782344062814', 2020, 14.9),
        (2, '9782723442282', 2003, 6.5)) x(n, i, y, p) join volume v on v.number = x.n join source s on s.name = 'BnF'`);
    await rows(`insert into volume_isbn (isbn13, volume_id, source_id) select '9782344041437', v.id, s.id from volume v, source s where v.number = 2 and s.kind = 'manual'`);
    expect(await rows("select isbn13 from best_isbn order by volume_id")).toEqual([{ isbn13: "9782344041420" }, { isbn13: "9782344041437" }]);
  });
  it("cache le jeton et les fonctions internes aux utilisateurs", async () => {
    await asUser(BOB, async () => {
      expect(await rows("select enabled from alert_setting")).toEqual([]);
      for (const sql of ["select token from alert_setting", "select * from due_alerts()", `select mark_alerts_sent('${ALICE}', '{1}')`, "select * from alert_sent"])
        await expect(rows(sql)).rejects.toThrow(/permission denied/);
    });
  });
  it("supprime le compte et toutes ses données, sans toucher aux autres", async () => {
    await asUser(BOB, () => rows("select import_owned('[{\"edition\":1,\"from\":1,\"to\":1}]')"));
    await asUser(ALICE, () => rows("select delete_my_account()"));
    expect(await rows("select email from auth.users")).toEqual([{ email: "bob@example.com" }]);
    expect(await rows("select distinct user_id from copy")).toEqual([{ user_id: BOB }]);
    expect(await rows("select 1 from alert_setting")).toEqual([]);
  });
});

it("bâtit le lien d'achat selon le modèle de leslibraires.ca", () => {
  expect(buyUrl("9782344062814", "77")).toBe("https://www.leslibraires.ca/ISBN/9782344062814/?a=77");
  expect(buyUrl("9782344062814", null)).toBe("https://www.leslibraires.ca/ISBN/9782344062814/");
  expect(affiliateId({})).toBeNull();
  expect(() => affiliateId({ LESLIBRAIRES_AFFILIATE_ID: "a=77" })).toThrow();
});

it("bâtit le lien Amazon par ISBN, y compris en 979", () => {
  expect(amazonUrl("9791042014209", "test-20")).toBe("https://www.amazon.ca/s?k=9791042014209&tag=test-20");
  expect(amazonUrl("9791042014209", null)).toBe("https://www.amazon.ca/s?k=9791042014209");
  expect(amazonTag({})).toBeNull();
  expect(() => amazonTag({ AMAZON_ASSOCIATE_TAG: "test-20&x=1" })).toThrow();
});

describe("envoi des alertes", () => {
  const env = { RESEND_API_KEY: "k", ALERT_FROM: "MyManga <a@example.com>", ALERT_ADDRESS: "1 rue X", SITE_URL: "https://exemple.ca/", LESLIBRAIRES_AFFILIATE_ID: "77", AMAZON_ASSOCIATE_TAG: "test-20" };
  const alert = (id: number): DueAlert => ({ user_id: `u${id}`, email: `u${id}@example.com`, token: "tok", items: [{ volume_id: id, title: "A <b>", number: 3, label: null, edition_name: "Simple", confirmed: false, isbn13: "9782344062814" }] });
  it("refuse de partir sans adresse d'expéditeur", () => {
    expect(alertConfig({ ...env, ALERT_ADDRESS: undefined })).toBeNull();
    expect(missingSettings(env)).toEqual(["CRON_SECRET", "SUPABASE_SECRET_KEY"]);
    expect([alertsReady(env), alertsReady({ ...env, CRON_SECRET: "a", SUPABASE_SECRET_KEY: "b" })]).toEqual([false, true]);
  });
  it("continue après un échec et ne marque que ce qui est parti", async () => {
    const seen: { key: unknown; body: { to: string[]; html: string; text: string; headers: Record<string, string> } }[] = [];
    const server = createServer((req, res) => {
      let raw = "";
      req.on("data", (d) => (raw += d)).on("end", () => { const body = JSON.parse(raw); seen.push({ key: req.headers["idempotency-key"], body }); res.writeHead(body.to[0].startsWith("u1") ? 500 : 200).end("{}"); });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const cfg = alertConfig({ ...env, RESEND_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` })!;
    const marked: string[] = [];
    expect(await sendAlerts([alert(1), alert(2)], cfg, async (a) => { marked.push(a.user_id); })).toEqual({ sent: 1, failed: 1 });
    server.close();
    expect(marked).toEqual(["u2"]);
    expect(seen[0]!.key).not.toBe(seen[1]!.key);
    expect(seen[1]!.body.html).toContain("A &lt;b&gt;");
    expect(seen[1]!.body.text).toMatch(/à confirmer[\s\S]*https:\/\/exemple\.ca\/desabonnement\?jeton=tok[\s\S]*1 rue X/);
    expect(seen[1]!.body.html).toContain("https://www.leslibraires.ca/ISBN/9782344062814/?a=77");
    expect(seen[1]!.body.text).toContain("Lien affilié");
    expect(JSON.stringify(seen)).not.toMatch(/amazon/i); // interdit par Amazon.ca
    expect(seen[1]!.body.headers["List-Unsubscribe"]).toContain("/api/desabonnement?jeton=tok");
  });
});
