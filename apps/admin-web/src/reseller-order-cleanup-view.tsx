import { useEffect, useRef, useState } from "react";
import type { ApiOptions } from "./admin-api.js";
import { cancelResellerOrders, pendingResellerOrders, type ResellerCleanupOrder } from "./reseller-order-cleanup.js";
import "./reseller-order-cleanup.css";
type Request = <T>(path: string, options?: ApiOptions) => Promise<T>;

export function ResellerOrderCleanup({ orders, request, onCancelled }: {
  orders: ResellerCleanupOrder[]; request: Request; onCancelled: (id: string) => void;
}) {
  const targets = pendingResellerOrders(orders);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const uncertain = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function remove() {
    if (lock.current || uncertain.current || !targets.length) return;
    const captured = targets.slice();
    const partial = captured.filter(o => (o.amountPaidArs || 0) > 0 || (o.amountPaidUsd || 0) > 0).length;
    if (!window.confirm(`Eliminar ${captured.length} orden(es) pendiente(s) asignadas a revendedores? Se cancelan sus reservas y se liberan sus asignaciones. Las ordenes directas y las ventas pagadas se conservan. La cancelacion queda en el historial.${partial ? ` Hay ${partial} con pagos parciales registrados: se conserva ese registro y no se emiten devoluciones de dinero.` : ""}`)) return;
    lock.current = true; setBusy(true); setError(""); setNotice(`Eliminando 0 de ${captured.length}...`);
    let done = 0;
    try {
      await cancelResellerOrders(captured, async id => {
        if (!mounted.current) throw new Error("Se detuvo el lote al salir de la pantalla.");
        const response = await request<{ sale: { id: string; status: string } }>(`/sales/${encodeURIComponent(id)}/cancel`, { method: "POST" });
        if (response.sale?.id !== id || response.sale.status !== "cancelled") throw new Error("No se pudo comprobar el resultado de la cancelacion.");
        if (mounted.current) onCancelled(id);
      }, (count, total) => { done = count; setNotice(`Eliminadas ${count} de ${total}.`); });
      setNotice(`Se eliminaron ${done} orden(es) pendiente(s) de revendedores. Volve al reinicio y prepara otra vista previa y respaldo.`);
    } catch (next) {
      // An interrupted response may already have committed. Reload actual state
      // before preparing another batch, rather than replaying the same IDs.
      uncertain.current = true;
      setError(`Se detuvo el lote despues de ${done} confirmadas. ${next instanceof Error ? next.message : "No se pudo completar."} Recarga la pagina antes de volver a intentar: una respuesta perdida puede haber cancelado la ultima orden.`);
    } finally { lock.current = false; setBusy(false); }
  }
  return <details className="panel reseller-order-cleanup">
    <summary>Eliminar pedidos pendientes de revendedores ({targets.length})</summary>
    <p>Incluye todas las ordenes pendientes o embaladas asignadas a revendedores, de todos los tableros. La cancelacion libera sus reservas; queda registrada en el historial.</p>
    <p>Las ordenes de compradores directos, las ventas pagadas y los precios se conservan.</p>
    <div className="reseller-cleanup-list" role="region" aria-label="Ordenes de revendedores a eliminar" tabIndex={0}>
      {targets.length ? targets.map(order => <p key={order.id}><strong>{order.customerName}</strong><span> · {order.id} · {order.status === "packed" ? "Embalada" : "Pendiente"}{(order.amountPaidArs || 0) > 0 || (order.amountPaidUsd || 0) > 0 ? " · Tiene pagos parciales registrados; no se devuelve dinero automaticamente" : ""}</span></p>) : <p>No hay ordenes pendientes asignadas a revendedores en Ordenes.</p>}
    </div>
    <button type="button" className="secondary-action danger-action" disabled={busy || uncertain.current || !targets.length} onClick={() => void remove()}>{busy ? "Eliminando..." : `Eliminar ${targets.length} orden(es) de revendedores`}</button>
    {notice ? <p role="status">{notice}</p> : null}
    {error ? <p className="field-error" role="alert">{error}</p> : null}
  </details>;
}
