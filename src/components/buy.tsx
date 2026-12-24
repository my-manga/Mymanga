import { affiliateId, buyUrl, DISCLOSURE } from "@/lib/buy";

export function BuyLink({ url, primary = false, children = "Acheter sur leslibraires.ca" }: { url: string; primary?: boolean; children?: React.ReactNode }) {
  return (
    <a className={primary ? "button" : "inline-flex min-h-11 items-center font-bold underline underline-offset-4"} href={url} target="_blank" rel="sponsored noopener">{children}</a>
  );
}

export const Buy = ({ isbn, primary }: { isbn: string; primary?: boolean }) => <BuyLink url={buyUrl(isbn)} primary={primary} />;

export const Disclosure = () => (affiliateId() ? <p className="text-soft">{DISCLOSURE}</p> : null);
