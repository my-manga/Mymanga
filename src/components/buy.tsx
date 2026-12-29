import { formatPrice } from "@/components/offer";
import { affiliateId, AMAZON_DISCLOSURE, amazonTag, DISCLOSURE, shops, titleSearch, type Shop } from "@/lib/buy";

/** Prix relevés ailleurs que là où on envoie acheter : on nomme toujours la provenance. Même ordre que la vue best_price. */
export const PRICE_SOURCES = ["leslibraires.ca", "Interforum Canada", "Archambault", "Librairie du Portage"];

const link = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";

/** Sans accès au serveur : le scan l'utilise dans le navigateur avec des liens déjà bâtis. */
export function ShopLinks({ links, primary = false }: { links: Shop[]; primary?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      {links.map((s, i) => (
        <a key={s.name} className={primary && i === 0 ? "button" : link} href={s.url} target="_blank" rel="sponsored noopener">
          {i === 0 ? `Acheter sur ${s.name}` : `ou sur ${s.name}`}
        </a>
      ))}
    </div>
  );
}

export const Buy = ({ isbn, primary, cents, from }: { isbn: string; primary?: boolean; cents?: number | null; from?: string | null }) => (
  <>
    {cents && <p><strong>{formatPrice(cents)}</strong> {from && from !== PRICE_SOURCES[0] ? `au Québec avant taxes, selon ${from}` : "sur leslibraires.ca, avant taxes"}</p>}
    <ShopLinks links={shops(isbn)} primary={primary} />
  </>
);

/** Quand l'ISBN manque : on le dit, parce qu'une recherche par titre peut montrer une autre édition. */
export function BuyByTitle({ name }: { name: string }) {
  const { name: shop, url } = titleSearch(name);
  return <p><a className={link} href={url} target="_blank" rel="sponsored noopener">Chercher par titre sur {shop}</a></p>;
}

export function Disclosure() {
  const lines = [affiliateId() || amazonTag() ? DISCLOSURE : null, amazonTag() ? AMAZON_DISCLOSURE : null].filter(Boolean);
  return lines.length > 0 ? <p className="mt-2 text-soft">{lines.join(" ")}</p> : null;
}
