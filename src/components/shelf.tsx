/** Une série en une ligne : les trous sont les tomes manquants. Décoratif, le texte à côté dit la même chose. */
export function Shelf({ numbers, owned, upcoming = [] }: { numbers: number[]; owned: number[]; upcoming?: number[] }) {
  const have = new Set(owned);
  const next = new Set(upcoming);
  const runs: { kind: string; from: number; size: number }[] = [];
  numbers.forEach((n, i) => {
    const kind = have.has(n) ? "fill-ink" : next.has(n) ? "fill-next" : "fill-ink/20";
    const last = runs.at(-1);
    if (last?.kind === kind) last.size++; else runs.push({ kind, from: i, size: 1 });
  });
  return (
    <svg aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full" viewBox={`0 0 ${numbers.length || 1} 1`} preserveAspectRatio="none">
      {runs.map((r) => <rect key={r.from} className={r.kind} x={r.from} width={r.size} height="1" />)}
    </svg>
  );
}
