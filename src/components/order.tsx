import { cancelOrder, placeOrder, receiveOrder } from "@/app/actions";
import { formatDay } from "@/lib/dates";
import { OrderNote } from "./order-note";

export type Order = { id: number; ordered_on: string; note: string | null; noted_on: string | null };

/** « Commandé le 1 janvier 2027 » et la note avec sa date, dits pareil sur la fiche, au scan et dans la liste. */
export function OrderFacts({ order, name }: { order: Omit<Order, "id">; name?: string | null }) {
  return (
    <>
      <p>Commandé le {formatDay(order.ordered_on)}{name && ` : ${name}`}.</p>
      {order.note && <p className="break-words">Note du {formatDay(order.noted_on!)} : {order.note}</p>}
    </>
  );
}

/** « label » nomme le tome pour qui écoute la page. « ask » ouvre le champ tant qu'il n'y a pas de note. */
export function OrderCard({ order, volume, edition, name, label, ask = false }: { order: Order; volume: number; edition: number; name?: string | null; label: string; ask?: boolean }) {
  const fields = (
    <>
      <input type="hidden" name="order" value={order.id} />
      <input type="hidden" name="volume" value={volume} />
      <input type="hidden" name="edition" value={edition} />
    </>
  );
  return (
    <div className="space-y-3">
      <OrderFacts order={order} name={name} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <form action={receiveOrder}>{fields}<button className="button">Je l&apos;ai reçu<span className="sr-only"> : {label}</span></button></form>
        <form action={cancelOrder}>{fields}<button className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">Annuler la commande<span className="sr-only"> : {label}</span></button></form>
      </div>
      <OrderNote key={order.note} order={order.id} volume={volume} note={order.note} open={ask && !order.note} label={label} />
    </div>
  );
}

export function OrderButton({ volume, edition, variant, label, className = "button-quiet" }: { volume: number; edition: number; variant?: number | null; label: string; className?: string }) {
  return (
    <form action={placeOrder}>
      <input type="hidden" name="volume" value={volume} />
      <input type="hidden" name="edition" value={edition} />
      {variant && <input type="hidden" name="variant" value={variant} />}
      <button className={className}>Je l&apos;ai commandé<span className="sr-only"> : {label}</span></button>
    </form>
  );
}
