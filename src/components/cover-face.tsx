const INKS = ["#7a2e4d", "#28527a", "#2d6257", "#7d5518", "#543a85", "#8f4030", "#3f6b2f"];
const inkOf = (title: string) => INKS[[...title].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % INKS.length];

/** La couverture dessinée, et l'image par-dessus quand on a son adresse. Sans la liste des fichiers : elle sert aussi dans le navigateur. */
export function CoverFace({ src, title, number, eager = false, className = "" }: {
  src: string | null; title: string; number?: number | string | null; eager?: boolean; className?: string;
}) {
  return (
    <span aria-hidden className={`cover ${className}`}>
      <span className="cover-face" style={{ backgroundColor: inkOf(title) }}>
      <span className="cover-title">{title}</span>
      {number != null && <span className="cover-number">{number}</span>}
      {/* Image déjà réduite et gardée par le CDN : next/image la retraiterait pour rien. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async" />}
      </span>
    </span>
  );
}
