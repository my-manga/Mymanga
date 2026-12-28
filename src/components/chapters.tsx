import { DISCLOSURE } from "@/lib/buy";
import { koboPrefix, koboUrl, type Chapters as Group } from "@/lib/chapters";

const out = { target: "_blank", rel: "sponsored noopener" };

/** Un bouton par chapitre : chacun mène à ce chapitre sur Kobo. */
export function Chapters({ groups, children }: { groups: Group[]; children?: React.ReactNode }) {
  if (!groups.length) return null;
  return (
    <section id="chapitres">
      <h2 className="subtitle">{groups.some((g) => g.tome === null) ? "Les chapitres pas encore en tome" : "Lire au chapitre"}</h2>
      <p className="mt-1 max-w-prose">En français sur Kobo, environ 1 $ le chapitre. Ça se lit dans l&apos;appli Kobo ou sur une liseuse Kobo.</p>
      {children}
      {groups.map((g) => (
        <div key={g.tome ?? "suite"} className="mt-4">
          {groups.length > 1 && <h3 className="font-bold">{g.tome ? `Futur tome ${g.tome}` : "Tome à confirmer"}</h3>}
          <ul className="mt-2 flex flex-wrap gap-2">
            {g.numbers.map((n) => (
              <li key={n}><a {...out} href={koboUrl(`${g.kobo} Chapitre ${n}`)} aria-label={`Chapitre ${n} sur Kobo`} className="inline-flex min-h-11 min-w-16 items-center justify-center rounded-full bg-sheet px-4 font-bold tabular-nums hover:bg-line">{n}</a></li>
            ))}
          </ul>
        </div>
      ))}
      {koboPrefix() && <p className="mt-3 text-soft">{DISCLOSURE}</p>}
    </section>
  );
}

export const KoboLink = ({ query, children }: { query: string; children: React.ReactNode }) => (
  <a {...out} href={koboUrl(query)} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{children}</a>
);
