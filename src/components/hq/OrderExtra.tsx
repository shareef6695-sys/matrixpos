/** The sales order's own fields, shown in the top card of the order form. */
export function OrderExtra({ clientRef, deliveryAddress }: { clientRef?: string | null; deliveryAddress?: string | null }) {
  return (
    <>
      <div><label className="label">Their order number (optional)</label><input name="clientRef" className="input" defaultValue={clientRef ?? ""} placeholder="e.g. PO-4471" maxLength={80} /></div>
      <div className="sm:col-span-2 lg:col-span-3"><label className="label">Deliver to (blank = the client&apos;s address)</label><input name="deliveryAddress" className="input" defaultValue={deliveryAddress ?? ""} placeholder="Site, building, street, district, city" maxLength={500} /></div>
    </>
  );
}
