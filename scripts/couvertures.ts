/**
 * Met en fichiers les couvertures des nouveaux tomes : npm run couvertures
 *   --base fichier.json   lit le catalogue d'un fichier plutôt que de la base
 *   --images dossier      prend l'image déjà téléchargée, nommée par son ISBN (vide : la BnF n'en a pas), plutôt que de la redemander
 *   --max 50              s'arrête après ce nombre de tomes
 * Une image déposée dans public/couvertures/<isbn>.webp (ou tome-<id>.webp) devient la couverture du tome, avant celle de la BnF.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { pickBooks, type Book } from "../src/lib/pick-cover";

type Batch = { source: "editeur" | "bnf"; date: string; files: Record<string, string> };
type Base = { books: Book[]; variants: { id: number; volume_id: number; isbn13: string }[]; volumes: number[] };
const DIR = "public/couvertures", LIST = "src/lib/covers.json";
const BNF = "https://openapi.bnf.fr/couverture/image/image/recupererImage?couverture=1&taille=originale&largeur=600&hauteur=900&EAN=";
const { values: args } = parseArgs({ options: { base: { type: "string" }, images: { type: "string" }, max: { type: "string" } } });
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function readBase(): Promise<Base> {
  if (args.base) return JSON.parse(readFileSync(args.base, "utf8"));
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const all = async <T>(table: string, columns: string, order: string) => {
    const rows: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select(columns).order(order).range(from, from + 999);
      if (error) throw error;
      rows.push(...(data as T[]));
      if (data.length < 1000) return rows;
    }
  };
  const [books, variants, volumes] = await Promise.all([
    all<Book>("volume_isbn", "isbn13, volume_id, published_year, cover_hash, cover_id", "isbn13"),
    all<Base["variants"][number]>("variant", "id, volume_id, isbn13", "id"), all<{ id: number }>("volume", "id", "id"),
  ]);
  return { books, variants: variants.filter((v) => v.isbn13), volumes: volumes.map((v) => v.id) };
}

let stopped = "";
/** L'image, null si la BnF n'en a pas (elle répond alors 500). Tout autre refus arrête la recherche. */
async function fromBnf(isbn: string): Promise<Buffer | null | undefined> {
  const local = args.images && `${args.images}/${isbn}`;
  if (local && existsSync(local)) { const image = readFileSync(local); return image.length ? image : null; }
  if (stopped) return undefined;
  try {
    const res = await fetch(BNF + isbn, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(30_000) });
    const body = Buffer.from(await res.arrayBuffer());
    await pause(500);
    if (res.ok && res.headers.get("content-type")?.startsWith("image/")) return body;
    if (res.status === 500) return null;
    stopped = `BnF : ${res.status}`;
  } catch (e) { stopped = `BnF : ${e}`; }
  return undefined;
}

const sign = (name: string, image: Buffer) => `${name}-${createHash("sha1").update(image).digest("hex").slice(0, 6)}`;
const small = (image: Buffer) => sharp(image).resize({ width: 300, withoutEnlargement: true }).avif({ quality: 45, effort: 1 }).toBuffer();

const { books, variants, volumes } = await readBase();
const batches = JSON.parse(readFileSync(LIST, "utf8")) as Batch[];
const today = new Date().toISOString().slice(0, 10);
const collectors = new Set(variants.map((v) => v.isbn13));
const byVolume = Map.groupBy(books, (b) => String(b.volume_id));
const find = (key: string) => batches.find((b) => key in b.files);
function put(source: Batch["source"], key: string, name: string) {
  const old = find(key);
  if (old?.files[key]) for (const file of [`p/${old.files[key]}.avif`, `g/${old.files[key]}.avif`, `g/${old.files[key]}.webp`]) if (old.files[key] !== name) rmSync(`${DIR}/${file}`, { force: true });
  if (old) delete old.files[key];
  let batch = batches.find((b) => b.source === source && b.date === today);
  if (!batch) batches.push((batch = { source, date: today, files: {} }));
  batch.files[key] = name;
}
for (const d of ["p", "g"]) mkdirSync(`${DIR}/${d}`, { recursive: true });

// 1. Les images choisies à la main.
const dropped = new Set(readdirSync(DIR).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)));
const byHand = [...dropped];
await Promise.all([0, 1, 2].map(async () => { for (let name = byHand.pop(); name; name = byHand.pop()) {
  const key = name.startsWith("tome-") ? name.slice(5) : String(books.find((b) => b.isbn13 === name)?.volume_id ?? "");
  if (!key) { console.warn(`${name} : aucun tome n'a cet ISBN.`); continue; }
  const image = readFileSync(`${DIR}/${name}.webp`), file = sign(name, image);
  writeFileSync(`${DIR}/p/${file}.avif`, await small(image));
  renameSync(`${DIR}/${name}.webp`, `${DIR}/g/${file}.webp`);
  put("editeur", key, file);
} }));

// 2. Celles de la BnF : les tomes sans fichier, et ceux dont le livre retenu a changé.
const wanted = [
  ...variants.map((v) => ({ key: `v${v.id}`, isbns: [v.isbn13], others: false })),
  ...volumes.map((id) => {
    const list = pickBooks(byVolume.get(String(id)) ?? [], collectors);
    return { key: String(id), isbns: list.filter((b) => !b.cover_hash).map((b) => b.isbn13), others: list.some((b) => b.cover_hash || b.cover_id) };
  }),
].filter(({ key, isbns }) => {
  const batch = find(key), name = batch?.files[key];
  return batch?.source !== "editeur" && isbns.length > 0 && (!name || !isbns.includes(name.split("-")[0]!));
}).slice(0, args.max ? Number(args.max) : undefined);
let added = 0, none = 0;
await Promise.all([0, 1, 2].map(async () => {
  for (let next = wanted.shift(); next; next = wanted.shift()) {
    const { key, isbns, others } = next;
    let unsure = false;
    let done = false;
    for (const isbn of isbns) {
      const raw = await fromBnf(isbn);
      if (raw === undefined) { unsure = true; break; }
      if (!raw) continue;
      try {
        const big = await sharp(raw).resize({ width: 500, withoutEnlargement: true }).avif({ quality: 45, effort: 1 }).toBuffer();
        const file = sign(isbn, big);
        writeFileSync(`${DIR}/p/${file}.avif`, await small(raw));
        writeFileSync(`${DIR}/g/${file}.avif`, big);
        put("bnf", key, file);
        done = true; added++;
        break;
      } catch (e) { console.warn(`${isbn} : image illisible.`, e); }
    }
    // Vide : plus rien à chercher pour les visiteurs. Absent : Inventaire ou Open Library l'ont, /couverture la montre sur demande.
    if (!done && !unsure && !others) { put("bnf", key, ""); none++; }
  }
}));

// Un tome retiré du catalogue emporte son fichier.
const known = new Set([...volumes.map(String), ...variants.map((v) => `v${v.id}`)]);
for (const b of batches) for (const key of Object.keys(b.files)) if (!known.has(key)) delete b.files[key];
const kept = new Set(batches.flatMap((b) => Object.values(b.files)));
for (const d of ["p", "g"]) for (const f of readdirSync(`${DIR}/${d}`)) if (!kept.has(f.replace(/\.\w+$/, ""))) rmSync(`${DIR}/${d}/${f}`);
writeFileSync(LIST, `[\n${batches.filter((b) => Object.keys(b.files).length).map((b) => JSON.stringify(b)).join(",\n")}\n]\n`);
console.log(`${dropped.size} images choisies à la main, ${added} de la BnF, ${none} tomes sans image.`);
if (stopped) { console.error(`Arrêt au premier refus. ${stopped}`); process.exitCode = 1; }
