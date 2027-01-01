"use client";

import Link from "next/link";
import { useCallback, useState, useTransition, type ReactNode, type SubmitEvent } from "react";
import { Cover } from "@/components/cover";
import { ShopLinks } from "@/components/buy";
import { toIsbn13 } from "@/lib/isbn";
import { formatDay } from "@/lib/dates";
import { listNames, STANDARD } from "@/lib/versions";
import { addScanned, linkIsbn, lookupIsbn, orderScanned, type ScanResult } from "./actions";
import { Camera } from "./camera";

type Edition = { id: number; name: string };
/** Avec « action », React viderait les champs même après une erreur. */
const keepFields = (handle: (form: FormData) => void) => (e: SubmitEvent<HTMLFormElement>) => {
  e.preventDefault();
  handle(new FormData(e.currentTarget));
};
const FAILED = "La recherche n'a pas abouti. Vérifie ta connexion et réessaie.";

export function Scanner({ editions, disclosure }: { editions: Edition[]; disclosure: ReactNode }) {
  const [result, setResult] = useState<ScanResult | null>(null);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const [pending, start] = useTransition();

  const run = useCallback((job: () => Promise<ScanResult | { error: string }>, done?: () => void) => {
    start(async () => {
      setError("");
      try {
        const res = await job();
        if ("error" in res) setError(res.error);
        else { setResult(res); done?.(); }
      } catch {
        setError(FAILED);
      }
      setSearching(false);
    });
  }, []);
  // La caméra s'arrête dès qu'un code est lu, puis repart si la recherche échoue.
  const onIsbn = useCallback((isbn: string) => { setSearching(true); run(() => lookupIsbn(isbn)); }, [run]);

  const manual = (form: FormData) => {
    const isbn = toIsbn13(String(form.get("isbn") ?? ""));
    if (isbn) onIsbn(isbn);
    else setError("Cet ISBN est invalide. Recopie les 13 chiffres sous le code-barres.");
  };
  const link = (form: FormData) => run(() => linkIsbn(result!.isbn, Number(form.get("edition")), Number(form.get("number"))));
  const again = () => { setResult(null); setAdded(false); setError(""); };

  const alert = <p role="alert" className="mt-3 font-bold text-obi">{error}</p>;

  if (!result) {
    return (
      <div className="mt-5">
        {searching ? <p role="status" className="py-10 text-lg font-bold">Recherche du tome</p> : <Camera onIsbn={onIsbn} />}
        {alert}
        <form onSubmit={keepFields(manual)} className="mt-4 space-y-1">
          <label className="block font-bold" htmlFor="isbn">Ou entre l&apos;ISBN</label>
          <div className="flex gap-2">
            <input className="field" id="isbn" name="isbn" inputMode="numeric" autoComplete="off" placeholder="978…" required />
            <button className="button shrink-0" disabled={pending}>Chercher</button>
          </div>
        </form>
      </div>
    );
  }

  const { found, isbn, buy } = result;
  const have = !!found?.mine.length;
  const orders = found?.orders ?? [];
  const waiting = !have && orders.length > 0;
  // Même code-barres pour la standard et une jaquette alternative : la personne regarde son livre et choisit.
  const choices = found && !found.variant_id && found.jackets?.length ? [{ id: null, name: STANDARD, owned: found.owned }, ...found.jackets].filter((c) => !c.owned) : [];
  const add = (jacket: number | null) => run(() => addScanned(isbn, jacket), () => setAdded(true));
  return (
    <div className="mt-5 space-y-5">
      {found ? (
        <>
          <div role="status" className={`flex items-center gap-5 rounded-2xl p-5 ${have || waiting ? "bg-next text-paper" : "bg-sheet"}`}>
            <Cover className="w-28 shrink-0" volume={found.volume_id} version={found.variant_id} title={found.title} number={found.number} eager />
            <div className="min-w-0">
            <p className="title leading-tight">{added ? "Ajouté" : found.owned ? "Tu l'as déjà" : have ? "Tu as ce tome" : waiting ? "Déjà commandé" : "Tu ne l'as pas"}</p>
            <p className="mt-2 text-xl font-bold">{found.title}, {found.label ?? `tome ${found.number}`}</p>
            {found.edition_name !== "Simple" && <p>Édition {found.edition_name}</p>}
            {found.variant_name && <p>{found.variant_name}</p>}
            {have && (found.variant_id || found.jackets?.length || !found.owned || found.mine.length > 1) && <p className="mt-1">Dans ta collection : {listNames(found.mine)}.</p>}
            {orders.map((o, i) => <div key={i} className="mt-1"><p>Commandé le {formatDay(o.ordered_on)}{o.name && ` : ${o.name}`}.</p>{o.note && <p className="break-words">Note du {formatDay(o.noted_on!)} : {o.note}</p>}</div>)}
            </div>
          </div>
          {choices.length > 0 && !added && (
            <div>
              <p className="font-bold">{have ? "Tu en as une autre sous la main?" : "Laquelle as-tu? Elles ont le même code-barres."}</p>
              <div className="mt-2 flex flex-wrap gap-2">{choices.map((c) => <button key={c.id ?? 0} className={have ? "button-quiet" : "button"} disabled={pending} onClick={() => add(c.id)}>{c.name}</button>)}</div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!found.owned && !choices.length && <button className="button" disabled={pending} onClick={() => add(null)}>{have ? "Ajouter aussi celle-ci" : waiting ? "Je l'ai reçu" : "Ajouter à ma collection"}</button>}
            {!have && !waiting && <button className="button-quiet" disabled={pending} onClick={() => run(() => orderScanned(isbn))}>Je l&apos;ai commandé</button>}
            <button className={(choices.length ? have : found.owned) ? "button" : "button-quiet"} disabled={pending} onClick={again}>Scanner un autre tome</button>
          </div>
          {!waiting && !(choices.length ? have : found.owned) && (
            <div>
              <ShopLinks links={buy} />
              {disclosure}
            </div>
          )}
          <Link className="inline-flex min-h-11 items-center underline" href={`/tome/${found.volume_id}`}>{waiting ? "Ajouter une note ou annuler" : "Voir la date et les prix"}</Link>
        </>
      ) : (
        <>
          <div role="status">
            <p className="subtitle text-2xl leading-tight">On ne connaît pas encore ce code</p>
            <p className="mt-2">Dis-nous quel tome c&apos;est. La prochaine fois, le scan le reconnaîtra. ISBN : {isbn}</p>
          </div>
          {editions.length > 0 && (
            <form onSubmit={keepFields(link)} className="space-y-3">
              <div>
                <label className="block font-bold" htmlFor="edition">Série</label>
                <select className="field" id="edition" name="edition" required defaultValue="">
                  <option value="" disabled>Choisis une série</option>
                  {editions.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold" htmlFor="number">Tome</label>
                <input className="field" id="number" name="number" type="number" inputMode="decimal" min="0" step="0.1" required />
              </div>
              <button className="button" disabled={pending}>Associer ce code</button>
              {alert}
            </form>
          )}
          <p>{editions.length ? "Ta série n'est pas dans la liste ? " : "Tu ne suis aucune série. "}<Link className="underline" href="/catalogue">Suis-la dans le catalogue</Link>, puis scanne de nouveau.</p>
          <button className="button-quiet" disabled={pending} onClick={again}>Scanner un autre tome</button>
        </>
      )}
      {(found || !editions.length) && alert}
    </div>
  );
}
