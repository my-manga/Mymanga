import { searchKey } from "./text";

/** « Miura Kentarō » et « Kentaro Miura » : le même nom, peu importe l'ordre, les accents et l'apostrophe. */
export const nameKey = (name: string) => searchKey(name.replace(/['’]/g, "")).split(" ").sort().join(" ");

/** Autres graphies relevées dans les notices de la BnF. */
const SPELLINGS: Record<string, string> = {
  "Kentaro Mura": "Kentarō Miura", "Miura Kouji": "Kōji Miura", "Kafuka Asagiri": "Kafka Asagiri", "Harukawa Sango": "Sango Harukawa",
  "Narita Ryohgo": "Ryōgo Narita", "Ryohgo Marita": "Ryōgo Narita", "Fujimoto Shinta": "Shinta Fujimoto", "Umino Chica": "Chika Umino",
  "Shuichi Sugeno": "Shūichi Shigeno", "Kousuke Oono": "Kōsuke Oono", "Yoshifumi Tozuka": "Yoshifumi Totsuka", "Yasuhiro Nightow": "Yasuhiro Naitō",
  "Yoko Akyama": "Yōkō Akiyama", "Hyu Ganatsu": "Natsu Hyūga", "Jetto Kusamura": "Jet Kusamura", "Nii Satoru": "Satoru Nii", "Kim Junghyun": "Junghyun Kim",
  "Pak Taejun": "Taejun Pak", "Murasaki Yukiya": "Yukiya Murasaki", "Kumeta Kôji": "Kōji Kumeta", "Jun Michizuki": "Jun Mochizuki",
  "Inoue Takehiko": "Takehiko Inoue", "Samura Hiroaki": "Hiroaki Samura", "Hara Yasuhisa": "Yasuhisa Hara", "Tsugumi Ohba": "Tsugumi Ōba", "Atsushi Ohkubo": "Atsushi Ōkubo", "Gureito Ō": "Oh! Great",
};
const spelling = new Map(Object.entries(SPELLINGS).map(([from, to]) => [nameKey(from), to]));

/** Traducteurs, préfaciers et studios que les notices rangent parmi les auteurs. */
const OTHERS = new Set(["Soizic Schoonbroodt", "David Pollet", "Géraldine Oudin", "Amira Zegrour", "Kevin Stocker", "Karine Rupp Stanko", "Aude Boyer", "Aline Kukor-Pitas",
  "Akiko Indei", "Pierre Fernande", "Emmanuel Bonavita", "Laetitia Aya Citroën", "Manon Debienne", "Sayaka Okada", "Sabrina Damoune", "Frédéric Malet", "Kette Amoruso",
  "Léa Le Dimma", "Virginie Nebbia", "Yves Le Quéré", "Claire Olivier", "Yacine Zerkoun", "Olivier Ledroit", "Shuji Takizawa", "Fumio Obata", "Hitomi Houjo", "Yoshio Nabeta",
  "Marie-Saskia Raynal", "Sébastien Langevin", "Coamix", "Studio Gaga", "Studio Charon", "Disciples", "Apperracing", "3B2S",
  "Digital Catapult Inc. Digital Catapult Inc."].map(nameKey));

/** Séries dont aucune notice ne nomme l'auteur. */
const UNNAMED: Record<string, string[]> = {
  "Card Captor Sakura": ["Clamp"], "Card Captor Sakura - Clear Card": ["Clamp"], "Chobits": ["Clamp"], "Kobato": ["Clamp"], "Magic Knight Rayearth": ["Clamp"], "xxxHolic Rei": ["Clamp"],
  "Darwin's Game": ["FLIPFLOPs"], "Wolf Guy": ["Kazumasa Hirai", "Yoshiaki Tabata", "Yūki Yugo"],
};

const accents = (name: string) => name.normalize("NFD").replace(/[^\p{M}]/gu, "").length;

/** Les vrais auteurs d'une série, chacun une seule fois et toujours écrit de la même façon. */
export function authorsOf(title: string, names: string[] | null): string[] {
  const found = new Map<string, string>();
  for (const raw of names ?? []) {
    const name = raw.replace(/\s*\(.*?\)/g, "").trim();
    const given = spelling.get(nameKey(name)) ?? name, key = nameKey(given);
    if (!key || OTHERS.has(key)) continue;
    const known = found.get(key);
    // La graphie avec ses accents, et pas toute en majuscules.
    if (!known || accents(given) > accents(known) || (/\p{Lu}{3}/u.test(known) && !/\p{Lu}{3}/u.test(given))) found.set(key, given);
  }
  return found.size ? [...found.values()] : UNNAMED[title] ?? [];
}
