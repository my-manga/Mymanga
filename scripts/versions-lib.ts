import type { Row } from "../src/lib/csv";
import { toIsbn13 } from "../src/lib/isbn";
import { KINDS, type Kind } from "../src/lib/versions";
import { slugify } from "../src/lib/text";
import { parsePublisher, type Db } from "./import-lib";

const kindOf = (raw = "") => (Object.keys(KINDS) as Kind[]).find((k) => KINDS[k].short === raw);

/** Collectors, éditions limitées et jaquettes publiés dans catalogue/versions.csv. Relançable : ne remplace rien. */
export async function importVersions(db: Db, rows: Row[]): Promise<number> {
  const versions = rows.map((r) => {
    const kind = kindOf(r["Genre"]), isbn = r["ISBN"] ? toIsbn13(r["ISBN"]) : null;
    if (!kind || (r["ISBN"] && !isbn) || !/^\d+$/.test(r["Tome"] ?? "") || !r["Version"]) throw new Error(`Version illisible : ${r["Série"]} ${r["Tome"]}, ${r["Version"]}.`);
    return { slug: slugify(r["Série"]!), publisher: parsePublisher(r["Éditeur"]!).name, edition: r["Édition"] || "Simple", number: Number(r["Tome"]), name: r["Version"], kind, isbn, year: Number(r["Année"]) || null, price: Number(r["Prix France"]) || null, contents: r["Contenu"] || null };
  });
  return (await db.query(
    `insert into variant (volume_id, name, kind, isbn13, published_year, list_price_eur, contents)
     select v.id, x.name, x.kind, x.isbn, x.year, x.price, x.contents
     from jsonb_to_recordset($1::jsonb) as x(slug text, publisher text, edition text, number int, name text, kind text, isbn text, year int, price numeric, contents text)
     join series s on s.slug = x.slug
     join edition e on e.series_id = s.id and e.name = x.edition and e.language = 'fr'
     join publisher p on p.id = e.publisher_id and (p.name = x.publisher or x.publisher = any(p.aliases))
     join volume v on v.edition_id = e.id and v.number = x.number
     on conflict do nothing returning id`, [JSON.stringify(versions)])).rows.length;
}
