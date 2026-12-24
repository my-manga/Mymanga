export type Range = { from: number; to: number };
export type ParseResult = { ok: true; ranges: Range[] } | { ok: false; error: string };

const PART = /^(\d+(?:\.\d)?)(?:\s*(?:-|–|—|à)\s*(\d+(?:\.\d)?))?$/i;

/** Lit « 1 à 49, 88-110 et 112 ». */
export function parseRanges(input: string): ParseResult {
  const parts = input.split(/[,;\n]|\s+et\s+/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { ok: false, error: "Entre au moins un numéro de tome." };
  const ranges: Range[] = [];
  for (const part of parts) {
    const m = PART.exec(part);
    if (!m) return { ok: false, error: `« ${part} » n'est pas un tome ni une plage. Exemple : 1 à 49, 88 à 110` };
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (to < from) return { ok: false, error: `La plage « ${part} » est à l'envers.` };
    ranges.push({ from, to });
  }
  return { ok: true, ranges };
}

export const inRanges = (n: number, ranges: Range[]) => ranges.some((r) => n >= r.from && n <= r.to);

/**
 * Résume une sélection en plages, selon l'ordre réel des tomes de l'édition :
 * un tome 10.5 au catalogue coupe donc la plage s'il n'est pas sélectionné.
 */
export function formatRanges(selected: number[], all: number[]): string {
  const set = new Set(selected);
  const runs: number[][] = [];
  let run: number[] = [];
  for (const n of [...all].sort((a, b) => a - b)) {
    if (set.has(n)) run.push(n);
    else if (run.length) { runs.push(run); run = []; }
  }
  if (run.length) runs.push(run);
  return runs
    .flatMap((r) => (r.length > 2 ? [`${r[0]} à ${r.at(-1)}`] : r.map(String)))
    .join(", ");
}
