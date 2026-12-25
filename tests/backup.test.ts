import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { dump, expired, fileName, restore } from "../scripts/backup-lib";
import { ALICE, testDb } from "./helpers";

it("sauvegarde puis restaure la même chose dans une base neuve", async () => {
  const { db } = await testDb();
  await db.exec(`
    insert into publisher (name) values ('Glénat');
    insert into series (title, slug, search_key) values ('L''été "spécial" 夏', 'ete', 'ete');
    insert into edition (series_id, publisher_id) select s.id, p.id from series s, publisher p;
    insert into volume (edition_id, number) select id, n from edition, generate_series(1, 3) n;
    insert into copy (user_id, volume_id, note) select '${ALICE}', id, 'note' from volume where number < 3;`);
  const file = await dump(db);

  const { db: fresh } = await testDb();
  await expect(restore(fresh, file)).rejects.toThrow("contient déjà des données"); // les comptes de test y sont
  await fresh.exec("delete from auth.users");
  await restore(fresh, file);
  const tables = (f: Buffer) => JSON.parse(gunzipSync(f).toString()).tables;
  expect(tables(await dump(fresh))).toEqual(tables(file));

  // Le prochain numéro suit les données restaurées.
  await fresh.exec("insert into volume (edition_id, number) select id, 4 from edition");
  expect((await fresh.query<{ n: number }>("select count(*)::int as n from volume")).rows[0]!.n).toBe(4);
  await expect(restore(fresh, file)).rejects.toThrow("contient déjà des données");
}, 30_000);

it("garde 30 jours de copies, toujours 3 au minimum, et rien d'autre ne s'efface", () => {
  const day = (n: number) => fileName(new Date(Date.UTC(2026, 0, n)));
  expect(day(1)).toBe("mymanga-2026-01-01T000000Z.json.gz");
  const now = new Date(Date.UTC(2026, 1, 9)); // 9 février
  expect(expired([day(5), "photo.jpg", day(1), day(20), day(30), day(35)], now)).toEqual([day(1), day(5)]);
  expect(expired([day(1), day(2), day(3)], now)).toEqual([]);
});
