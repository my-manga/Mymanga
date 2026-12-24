export const formatPrice = (cents: number) => (cents / 100).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

export function Offer({ url, retailer, cents }: { url: string; retailer: string; cents: number | null }) {
  return (
    <a className="inline-flex min-h-11 items-center font-bold underline underline-offset-4" href={url} target="_blank" rel="noopener noreferrer">
      {cents === null ? `Voir chez ${retailer}` : `${formatPrice(cents)} chez ${retailer}`}
    </a>
  );
}
