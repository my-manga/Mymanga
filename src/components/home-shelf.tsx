import { Cover } from "./cover";

export type Sample = { title: string; volumes: { id: number; number: number }[] };
const COUNT = 5, MISSING = 4;

/** Ce que le site fait, montré sur une vraie série. C'est un exemple, et l'étiquette le dit : ce n'est la collection de personne. */
export function HomeShelf({ sample }: { sample: Sample | null }) {
  return (
    <section aria-label="Exemple de bibliothèque" className="panel relative grid grid-cols-[1fr_7rem] items-end gap-x-3 overflow-hidden px-3 py-2 sm:grid-cols-[1fr_9rem] sm:p-5 lg:grid-cols-[1fr_13rem] lg:gap-x-5 lg:p-7">
      <div className="col-start-1 min-w-0 self-center">
        <div className="flex items-center gap-2 whitespace-nowrap sm:gap-3">
          <h2 className="font-display text-base font-extrabold sm:text-xl lg:text-2xl">Ta bibliothèque</h2>
          <span className="rounded-md border border-soft px-1.5 text-[11px] font-bold leading-5 text-soft sm:text-sm sm:leading-6">Exemple</span>
        </div>
        <p className="sr-only">{sample ? `${sample.title} : ` : ""}tu as les tomes 1, 2, 3 et 5, il te manque le tome {MISSING}.</p>
        <ol aria-hidden className="mt-2 grid grid-cols-5 gap-1.5 sm:mt-4 sm:gap-2.5">
          {Array.from({ length: COUNT }, (_, i) => i + 1).map((n) => (
            <li key={n}>
              {n === MISSING ? (
                <span className="grid aspect-2/3 place-items-center rounded-[3px_6px_6px_3px] border-2 border-dashed border-next text-center text-xs font-bold leading-tight text-next lg:text-[11px]">
                  <span className="font-display text-xl sm:hidden">?</span><span className="max-sm:hidden">Tome<br />manquant</span>
                </span>
              ) : (
                <Cover volume={sample?.volumes.find((v) => v.number === n)?.id} title={sample?.title ?? "Exemple"} eager />
              )}
              <span className={`mt-1 block text-center font-display text-xs font-black leading-none sm:mt-2 sm:text-base ${n === MISSING ? "text-next" : ""}`}>{n}</span>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex items-center gap-3 text-xs font-bold sm:mt-5 sm:text-base">
          <span className="shrink-0">{COUNT - 1} tomes sur {COUNT}</span>
          <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-line sm:h-2.5"><span className="block h-full rounded-full bg-next" style={{ width: `${(COUNT - 1) / COUNT * 100}%` }} /></span>
        </div>
      </div>
      {/* Sur téléphone, un plan rapproché : en entier, ses traits se perdraient. */}
      <div className="sun max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:w-[7.75rem] max-sm:overflow-hidden max-sm:[mask-image:linear-gradient(to_right,transparent,#000_16%)] sm:-m-3 sm:p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- déjà réduite, et la transparence doit rester */}
        <img src="/marque/tomo.webp" alt="Tomo, le renard de MyManga, lit un manga" width={613} height={623} className="h-auto max-w-none max-sm:mt-2 max-sm:w-[138%] max-sm:-translate-x-[27%] sm:w-full" />
      </div>
    </section>
  );
}
