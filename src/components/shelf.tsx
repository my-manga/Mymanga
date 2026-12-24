/** Aperçu décoratif : le texte à côté donne la même information aux lecteurs d'écran. */
export function Shelf({ numbers, owned, upcoming = [] }: { numbers: number[]; owned: number[]; upcoming?: number[] }) {
  const have = new Set(owned);
  const next = new Set(upcoming);
  return (
    <div aria-hidden className="flex flex-wrap gap-x-[2px] gap-y-2">
      {numbers.map((n) => (
        <span key={n} className={`spine h-11 w-[9px] ${have.has(n) ? "spine-owned" : next.has(n) ? "spine-next" : "spine-missing"}`} />
      ))}
    </div>
  );
}
