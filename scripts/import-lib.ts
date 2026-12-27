import type { Row } from "../src/lib/csv";
import { toIsbn13 } from "../src/lib/isbn";
import { inRanges, parseRanges } from "../src/lib/ranges";
import { searchKey, slugify } from "../src/lib/text";

/** Interface commune à pg et à PGlite. */
export type Db = { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
export type Report = { series: number; volumes: number; isbns: number; dates: number; offers: number; copies: number; warnings: string[] };

const STATUS: Record<string, string> = { "en cours": "ongoing", terminee: "finished", "en pause": "paused", abandonnee: "cancelled" };
const RETAILERS: Record<string, string> = { "www.leslibraires.ca": "leslibraires.ca", "www.archambault.ca": "Archambault", "www.renaud-bray.com": "Renaud-Bray" };

/** « Crunchyroll Éditions (ex-Kazé) » -> nom + ancien nom. */
export function parsePublisher(raw: string) {
  const m = /^(.*?)\s*\(ex-(.+)\)$/.exec(raw);
  return { name: m?.[1] ?? raw, aliases: m?.[2] ? [m[2]] : [] };
}

export function parsePrice(raw: string): number | null {
  const m = /^(\d+)(?:[.,](\d{2}))?\s*(?:\$|\$ ?CA)?$/.exec(raw.trim());
  return m ? Number(m[1]) * 100 + Number(m[2] ?? 0) : null;
}

/** AAAA-MM-JJ, ou AAAA-MM quand le jour n'est pas connu. */
export function parseDate(raw: string): { on: string; precision: "day" | "month" } | null {
  if (/^\d{4}-\d{2}$/.test(raw)) return parseDate(`${raw}-01`) && { on: `${raw}-01`, precision: "month" };
  const d = new Date(`${raw}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) && !isNaN(d.getTime()) && d.toISOString().startsWith(raw) ? { on: raw, precision: "day" } : null;
}

/** Relançable sans créer de doublons. L'appelant gère la transaction. */
export async function importCatalogue(db: Db, input: { series: Row[]; volumes?: Row[]; isbns?: Row[]; userEmail?: string }): Promise<Report> {
  const report: Report = { series: 0, volumes: 0, isbns: 0, dates: 0, offers: 0, copies: 0, warnings: [] };
  const warn = (m: string) => report.warnings.push(m);
  const id = async (sql: string, params: unknown[]) => Number((await db.query(sql, params)).rows[0]!.id);

  const upsertPublisher = async (raw: string) => {
    const { name, aliases } = parsePublisher(raw);
    const { rows } = await db.query("select id from publisher where name = $1 or $1 = any(aliases) order by (name = $1) desc limit 1", [name]);
    if (!rows[0]) return id("insert into publisher (name, aliases) values ($1, $2) returning id", [name, aliases]);
    await db.query("update publisher set aliases = array(select distinct unnest(aliases || $2::text[])) where id = $1", [rows[0].id, aliases]);
    return Number(rows[0].id);
  };
  // D'abord les noms qui déclarent un ancien nom, pour que « Kazé » seul s'y rattache.
  const names = [...input.series, ...(input.volumes ?? [])].map((r) => r["Éditeur"]!).filter(Boolean);
  for (const n of names.sort((a, b) => Number(b.includes("(ex-")) - Number(a.includes("(ex-")))) await upsertPublisher(n);

  const upsertEdition = async (row: Row, status?: string) => {
    const title = row["Série"]!;
    const series = await id(
      `insert into series (title, slug, search_key) values ($1, $2, $3)
       on conflict (slug) do update set title = excluded.title, search_key = excluded.search_key returning id`,
      [title, slugify(title), searchKey(title)]);
    return id(
      `insert into edition (series_id, publisher_id, name, status) values ($1, $2, $3, coalesce($4, 'ongoing'))
       on conflict (series_id, publisher_id, name, language) do update set status = coalesce($4, edition.status) returning id`,
      [series, await upsertPublisher(row["Éditeur"]!), row["Édition"] || "Simple", status ?? null]);
  };

  let userId: unknown;
  if (input.userEmail) {
    userId = (await db.query("select id from auth.users where email = lower($1)", [input.userEmail])).rows[0]?.id;
    if (!userId) throw new Error("Aucun compte pour ce courriel. Connecte-toi une première fois dans l'app, puis relance.");
  }

  for (const row of input.series) {
    const title = row["Série"], count = Number(row["Tomes parus en français"]);
    if (!title || !row["Éditeur"] || !Number.isInteger(count) || count < 1 || count > 500) {
      warn(`${title || "Ligne sans titre"} : éditeur ou nombre de tomes à préciser, série ignorée.`);
      continue;
    }
    const rawStatus = row["Statut de la série"] ?? "";
    const status = STATUS[searchKey(rawStatus)];
    if (rawStatus && !status) warn(`${title} : statut « ${rawStatus} » inconnu.`);
    const edition = await upsertEdition(row, status);
    report.series++;
    report.volumes += (await db.query(
      "insert into volume (edition_id, number) select $1, n from generate_series(1, $2::int) n on conflict (edition_id, number) do nothing returning id",
      [edition, count])).rows.length;

    if (!userId) continue;
    await db.query("insert into follow (user_id, edition_id) values ($1, $2) on conflict do nothing", [userId, edition]);
    const raw = row["Tomes possédés (à entrer)"] ?? row["Tomes possédés"];
    if (!raw) continue;
    const parsed = parseRanges(raw);
    if (!parsed.ok) { warn(`${title} : ${parsed.error}`); continue; }
    const vols = (await db.query("select id, number from volume where edition_id = $1 and number is not null", [edition])).rows
      .filter((v) => inRanges(Number(v.number), parsed.ranges)).map((v) => v.id);
    report.copies += (await db.query(
      `insert into copy (user_id, volume_id) select $1, v from unnest($2::bigint[]) v
       where not exists (select 1 from copy where user_id = $1 and volume_id = v) returning id`, [userId, vols])).rows.length;
    if (parsed.ranges.some((r) => r.to > count)) warn(`${title} : des tomes possédés dépassent le tome ${count}, ils sont ignorés.`);
  }

  const source = await id("insert into source (name, kind) values ('Import CSV', 'manual') on conflict (name) do update set kind = 'manual' returning id", []);
  for (const row of input.volumes ?? []) {
    const label = `${row["Série"]} ${row["Tome"]}`;
    if (!row["Série"] || !row["Éditeur"] || !/^\d+(\.\d)?$/.test(row["Tome"] ?? "")) { warn(`${label} : ligne incomplète, tome ignoré.`); continue; }
    const edition = await upsertEdition(row);
    const volume = await id(
      `insert into volume (edition_id, number) values ($1, $2)
       on conflict (edition_id, number) do update set number = excluded.number returning id`, [edition, row["Tome"]]);
    if (row["ISBN"]) {
      const isbn = toIsbn13(row["ISBN"]);
      if (isbn) await db.query("insert into volume_isbn (isbn13, volume_id, source_id) values ($1, $2, $3) on conflict (isbn13) do update set volume_id = excluded.volume_id, source_id = excluded.source_id", [isbn, volume, source]);
      else warn(`${label} : ISBN « ${row["ISBN"]} » invalide.`);
    }

    for (const [col, territory] of [["Sortie France", "FR"], ["Sortie Québec", "QC"]] as const) {
      if (!row[col]) continue;
      const date = parseDate(row[col]);
      if (!date) { warn(`${label} : date « ${row[col]} » illisible.`); continue; }
      await db.query(
        `insert into release_date (volume_id, territory, source_id, released_on, precision, confirmed)
         values ($1, $2, $3, $4::date, $5, $4::date <= current_date)
         on conflict (volume_id, territory, source_id) do update set released_on = excluded.released_on,
           precision = excluded.precision, confirmed = excluded.confirmed, observed_at = now()`,
        [volume, territory, source, date.on, date.precision]);
      report.dates++;
    }

    const link = row["Lien d'achat"];
    if (!link) continue;
    const url = URL.canParse(link) ? new URL(link) : null;
    const retailer = url && url.protocol === "https:" ? RETAILERS[url.host] : undefined;
    if (!retailer) { warn(`${label} : librairie inconnue pour ce lien.`); continue; }
    const price = parsePrice(row["Prix QC ($ CA)"] ?? "");
    if (row["Prix QC ($ CA)"] && price === null) warn(`${label} : prix « ${row["Prix QC ($ CA)"]} » illisible.`);
    const retailerId = await id("insert into retailer (name, url) values ($1, $2) on conflict (name) do update set url = excluded.url returning id", [retailer, url!.origin]);
    await db.query(
      `insert into offer (volume_id, retailer_id, price_cents, url) values ($1, $2, $3, $4)
       on conflict (volume_id, retailer_id) do update set price_cents = excluded.price_cents, url = excluded.url, checked_at = now()`,
      [volume, retailerId, price, link]);
    report.offers++;
  }

  if (input.isbns?.length) {
    const feed = await id("insert into source (name, kind) values ('Bibliothèque nationale de France', 'feed') on conflict (name) do update set kind = 'feed' returning id", []);
    const valid = input.isbns.filter((r) => toIsbn13(r["ISBN"] ?? "") && /^\d+$/.test(r["Tome"] ?? ""));
    if (valid.length < input.isbns.length) warn(`${input.isbns.length - valid.length} lignes d'ISBN illisibles.`);
    // Un ISBN déjà rattaché, à la main ou par un scan, garde son tome.
    report.isbns = (await db.query(
      `insert into volume_isbn (isbn13, volume_id, source_id, published_year, list_price_eur)
       select x.isbn, v.id, $1, x.year, x.price
       from unnest($2::text[], $3::text[], $4::text[], $5::int[], $6::int[], $7::numeric[], $8::text[]) as x(slug, publisher, isbn, number, year, price, edition)
       join series s on s.slug = x.slug
       join edition e on e.series_id = s.id and e.name = x.edition and e.language = 'fr'
       join publisher p on p.id = e.publisher_id and (p.name = x.publisher or x.publisher = any(p.aliases))
       join volume v on v.edition_id = e.id and v.number = x.number
       on conflict (isbn13) do nothing returning isbn13`,
      [feed, valid.map((r) => slugify(r["Série"]!)), valid.map((r) => parsePublisher(r["Éditeur"]!).name), valid.map((r) => toIsbn13(r["ISBN"]!)),
        valid.map((r) => Number(r["Tome"])), valid.map((r) => Number(r["Année"]) || null), valid.map((r) => Number(r["Prix France"]) || null), valid.map((r) => r["Édition"] || "Simple")])).rows.length;
    const listed = valid.filter((r) => parseDate(r["Entrée BnF"] ?? "")?.precision === "day");
    if (listed.length) await db.query(
      `update volume_isbn i set listed_on = x.day from unnest($1::text[], $2::date[]) as x(isbn, day)
       where i.isbn13 = x.isbn and i.listed_on is distinct from x.day`,
      [listed.map((r) => toIsbn13(r["ISBN"]!)), listed.map((r) => r["Entrée BnF"])]);
  }
  return report;
}
