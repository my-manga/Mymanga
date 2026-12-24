import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import pg from "pg";
import { fetchRecords, matchVolumes } from "./bnf-lib";

/** Complète les ISBN des éditions « Simple » à partir du catalogue de la BnF (Licence Ouverte). */
const { values } = parseArgs({ options: { "dry-run": { type: "boolean" }, all: { type: "boolean" } } });
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL absente de .env.local.");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

try {
  const { rows: editions } = await db.query<{ id: string; title: string; numbers: string[]; known: string }>(
    `select e.id, s.title, array_agg(distinct v.number) as numbers, count(distinct i.volume_id) as known
     from edition e join series s on s.id = e.series_id join volume v on v.edition_id = e.id
     left join volume_isbn i on i.volume_id = v.id
     where e.name = 'Simple' and e.language = 'fr' and v.number is not null
     group by e.id, s.title having $1 or count(distinct i.volume_id) < count(distinct v.id) order by s.title`, [values.all ?? false]);
  const source = values["dry-run"] ? null : (await db.query(
    "insert into source (name, kind) values ('Bibliothèque nationale de France', 'feed') on conflict (name) do update set kind = 'feed' returning id")).rows[0].id;

  const report: Record<string, string>[] = [];
  const queue = [...editions];
  const save: (() => Promise<void>)[] = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      const edition = e;
      const numbers = edition.numbers.map(Number);
      try {
        const { isbns, details, note } = matchVolumes(edition.title, numbers, await fetchRecords(edition.title));
        const missing = numbers.filter((n) => ![...isbns.values()].includes(n)).sort((a, b) => a - b);
        report.push({ Série: edition.title, Trouvés: `${numbers.length - missing.length}/${numbers.length}`, Remarque: note ?? (missing.length ? `sans ISBN : ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? "…" : ""}` : "") });
        if (isbns.size) save.push(async () => {
          // Un ISBN déjà saisi à la main n'est jamais remplacé.
          await db.query(
            `insert into volume_isbn (isbn13, volume_id, source_id, published_year, list_price_eur)
             select x.isbn, v.id, $4, x.year, x.price from unnest($1::text[], $2::numeric[], $5::int[], $6::numeric[]) as x(isbn, number, year, price)
             join volume v on v.edition_id = $3 and v.number = x.number
             on conflict (isbn13) do update set published_year = excluded.published_year, list_price_eur = excluded.list_price_eur`,
            [[...isbns.keys()], [...isbns.values()], edition.id, source, [...isbns.keys()].map((i) => details.get(i)!.year), [...isbns.keys()].map((i) => details.get(i)!.price)]);
        });
      } catch (err) {
        report.push({ Série: edition.title, Trouvés: "échec", Remarque: (err as Error).message });
        process.exitCode = 1;
      }
    }
  }));
  if (!values["dry-run"]) for (const s of save) await s();
  console.table(report.sort((a, b) => a["Série"]!.localeCompare(b["Série"]!, "fr")));
  if (values["dry-run"]) console.log("Essai seulement : rien n'a été enregistré.");
} finally {
  await db.end();
}
