const INKS = ["#7a2e4d", "#28527a", "#2d6257", "#7d5518", "#543a85", "#8f4030", "#3f6b2f"];
const inkOf = (title: string) => INKS[[...title].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % INKS.length];

type Volume = number | null | (number | undefined)[];
/** Plusieurs tomes : le premier qui a une image sert de couverture à la série. */
const pathOf = (volume: Volume) => (Array.isArray(volume) ? volume : [volume]).filter((v) => v != null).slice(0, 3).join("-");

/** Couverture du tome. Dessous, une couverture dessinée reste visible si aucune source n'en a. « v=9 » écarte les images gardées par les navigateurs et l'application : à augmenter quand une couverture est corrigée ou ajoutée. */
export function Cover({ volume, version, title, number, large = false, eager = false, className = "" }: {
  volume?: Volume; version?: number | null; title: string; number?: number | string | null; large?: boolean; eager?: boolean; className?: string;
}) {
  // La version d'abord, puis le tome si elle n'a pas d'image.
  const path = [version && `v${version}`, pathOf(volume ?? null)].filter(Boolean).join("-");
  return (
    <span aria-hidden className={`cover ${className}`}>
      <span className="cover-face" style={{ backgroundColor: inkOf(title) }}>
      <span className="cover-title">{title}</span>
      {number != null && <span className="cover-number">{number}</span>}
      {/* Image déjà réduite et gardée par le CDN : next/image la retraiterait pour rien. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {path && <img src={`/couverture/${large ? "grande" : "petite"}/${path}?v=13`} alt="" loading={eager ? "eager" : "lazy"} decoding="async" />}
      </span>
    </span>
  );
}

/** Fond de page tiré de la couverture, comme la lumière d'une vitrine. */
export const Backdrop = ({ volume }: { volume?: Volume }) => !pathOf(volume ?? null) ? null : (
  <span aria-hidden className="backdrop">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`/couverture/petite/${pathOf(volume!)}?v=13`} alt="" />
  </span>
);
