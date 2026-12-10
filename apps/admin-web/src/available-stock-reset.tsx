import { useEffect, useRef, useState } from "react";
import type { AvailableStockResetPreview, AvailableStockResetBackup, AvailableStockResetReceipt } from "@ultimoturno/domain";
import type { ApiOptions } from "./admin-api.js";
import "./available-stock-reset.css";
type Request = <T>(path: string, options?: ApiOptions) => Promise<T>;

export function AvailableStockResetPanel({ request, onApplied }: { request: Request; onApplied: () => Promise<unknown> }) {
  const [preview, setPreview] = useState<AvailableStockResetPreview | null>(null);
  const [retireResellers, setRetireResellers] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [saved, setSaved] = useState(false);
  const [offered, setOffered] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<AvailableStockResetReceipt | null>(null);
  const [expired, setExpired] = useState(false);
  const lock = useRef(false);
  const requestId = useRef("");
  const attemptedInput = useRef<Record<string, string> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!preview) return;
    const tick = () => setExpired(Date.parse(preview.expiresAt) <= Date.now());
    tick(); const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [preview]);
  async function run(kind: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(kind); setError("");
    try { await work(); }
    catch (next) { setError(next instanceof Error ? next.message : "No se pudo completar. Volve a intentar."); }
    finally { lock.current = false; setBusy(""); }
  }
  async function prepare() {
    setPreview(null); setReceipt(""); setSaved(false); setOffered(false); setConfirmation(""); setResult(null); requestId.current = ""; attemptedInput.current = null;
    const next = await request<AvailableStockResetPreview>("/inventory/available-reset/preview", { method: "POST", body: retireResellers ? { retireResellerAssignments: true, cancelPendingResellerPortalOrders: true } : {} });
    setPreview(next); heading.current?.focus();
  }
  async function download() {
    if (!preview) return;
    setSaved(false); setOffered(false); setReceipt("");
    const name = `ultimoturno-respaldo-disponible-${preview.previewId}.json`;
    const picker = (window as unknown as { showSaveFilePicker?: (options: unknown) => Promise<{ createWritable: () => Promise<{ write: (blob: Blob) => Promise<void>; close: () => Promise<void> }> }> }).showSaveFilePicker;
    // Open while the click still provides user activation, before the network request.
    const handle = picker ? await picker.call(window, { suggestedName: name, types: [{ description: "Respaldo JSON", accept: { "application/json": [".json"] } }] }) : null;
    const data = await request<{ backup: AvailableStockResetBackup; backupReceipt: string }>("/inventory/available-reset/backup", {
      method: "POST", body: { previewId: preview.previewId, snapshotHash: preview.snapshotHash } });
    const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: "application/json" });
    if (handle) {
      const writable = await handle.createWritable(); await writable.write(blob); await writable.close();
      setSaved(true);
    } else {
      const url = URL.createObjectURL(blob);
      try { const link = document.createElement("a"); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); }
      finally { window.setTimeout(() => URL.revokeObjectURL(url), 30000); }
      setOffered(true);
    }
    setReceipt(data.backupReceipt);
  }
  async function apply() {
    if (!attemptedInput.current && (!preview || !receipt || !saved || expired || preview.blockers.length || confirmation !== "REINICIAR STOCK DISPONIBLE")) return;
    // Preserve this ID after a lost response so retry returns the original receipt.
    requestId.current ||= crypto.randomUUID();
    attemptedInput.current ||= { previewId: preview!.previewId, snapshotHash: preview!.snapshotHash, backupReceipt: receipt, requestId: requestId.current, confirmation };
    const next = await request<AvailableStockResetReceipt>("/inventory/available-reset/apply", { method: "POST", body: attemptedInput.current });
    setResult(next); setPreview(null); setReceipt("");
    try { await onApplied(); } catch { setError("El reinicio se completo. No se pudo actualizar la pantalla; recarga para ver las cantidades actuales."); }
  }
  return <section className="available-stock-reset" aria-label="Reiniciar stock disponible">
    <h3 ref={heading} tabIndex={-1}>Reiniciar stock disponible</h3>
    <p>Retira las unidades libres del inventario central. Conserva las reservas de los paquetes, las ordenes directas, pagos, cartas, imagenes y precios.</p>
    <p>Los paquetes ya separados no se vuelven a escanear. La importacion automatica de Mault debe seguir apagada.</p>
    <label className="available-reset-check"><input type="checkbox" checked={retireResellers} disabled={Boolean(busy) || Boolean(attemptedInput.current)} onChange={event => {
      setRetireResellers(event.target.checked); setPreview(null); setReceipt(""); setSaved(false); setOffered(false); setConfirmation(""); setError(""); setResult(null);
    }} />Dar de baja las asignaciones de todos los revendedores y cancelar sus pedidos pendientes del antiguo portal</label>
    <p>Al confirmar el reinicio, se retiran sus saldos de stock central y se cancelan los pedidos del antiguo portal que usan este stock y todavia no fueron pagados ni confirmados como venta. Quedan registrados en el historial. Las cuentas, ventas anteriores y ordenes directas se conservan.</p>
    <button type="button" className="secondary-action" disabled={Boolean(busy)} onClick={() => void run("preview", prepare)}>{busy === "preview" ? "Preparando..." : "Preparar vista previa"}</button>
    {preview ? <div>
      <dl><div><dt>Unidades actuales</dt><dd>{preview.totals.unitsOnHand.toLocaleString("es-AR")}</dd></div>
        <div><dt>Reservadas que se conservan</dt><dd>{preview.totals.protectedUnits.toLocaleString("es-AR")}</dd></div>
        <div><dt>Disponibles que se retiran</dt><dd>{preview.totals.unitsToRemove.toLocaleString("es-AR")}</dd></div></dl>
      <p>{preview.totals.itemsToChange} fichas cambiarian. La vista previa vence a las {new Date(preview.expiresAt).toLocaleTimeString("es-AR")}.</p>
      {preview.retireResellerAssignments && preview.resellerRetirement ? <p><strong>Baja de asignaciones:</strong> {preview.resellerRetirement.units} unidades en {preview.resellerRetirement.assignments} asignaciones de {preview.resellerRetirement.resellers} revendedores. Se incluyen en el respaldo y se retiran junto al disponible.</p> : null}
      {preview.resellerPortalCancellation ? <div><p><strong>Pedidos del antiguo portal a cancelar:</strong> {preview.resellerPortalCancellation.orders} pedidos, con {preview.resellerPortalCancellation.units} unidades. Se incluyen en el respaldo y se cancelan al confirmar el reinicio.</p>
        {preview.resellerPortalCancellation.orders ? <details><summary>Ver pedidos del portal a cancelar ({preview.resellerPortalCancellation.orders})</summary><ul>{preview.resellerPortalCancellation.orderIds.map(id => <li key={id}>{id}</li>)}</ul></details> : null}</div> : null}
      {preview.blockers.length ? <div role="alert"><strong>No se puede reiniciar:</strong><ul>{preview.blockers.map((b, i) => <li key={i}>{b.message}</li>)}</ul></div> : null}
      <details><summary>Ver todas las cartas ({preview.rows.length})</summary><div className="available-reset-rows" tabIndex={0} role="region" aria-label="Cartas del reinicio">
        {preview.rows.map(r => <p key={r.inventoryItemId}><strong>{r.name}</strong> · {r.expansion} · #{r.cardNumber} · {r.sku}<br />Actual: {r.quantityOnHand} · Reservado: {r.quantityReserved} · Retirar: {r.unitsToRemove} · Queda: {r.quantityOnHandAfter}</p>)}
      </div></details>
      <p>Descarga y conserva el respaldo de cantidades antes de confirmar. No es una copia completa de la base.</p>
      {expired ? <p role="alert">La vista previa vencio. {attemptedInput.current ? "Si ya intentaste confirmar, podes consultar el resultado reintentando la misma solicitud." : "Prepara otra y descarga un nuevo respaldo."}</p> : null}
      <button type="button" className="secondary-action" disabled={Boolean(busy) || expired || Boolean(requestId.current)} onClick={() => void run("backup", download)}>{busy === "backup" ? "Guardando respaldo..." : "Descargar respaldo"}</button>
      {offered ? <label className="available-reset-check"><input type="checkbox" disabled={Boolean(busy)} checked={saved} onChange={e => setSaved(e.target.checked)} />Confirmo que el archivo se descargo y lo guarde.</label> : null}
      {saved ? <p role="status">Respaldo guardado.</p> : null}
      <label>Para confirmar, escribi REINICIAR STOCK DISPONIBLE<input aria-label="Confirmacion del reinicio" value={confirmation} disabled={Boolean(busy) || Boolean(attemptedInput.current)} onChange={e => setConfirmation(e.target.value)} autoComplete="off" /></label>
      <button type="button" className="secondary-action danger-action" disabled={Boolean(busy) || (!attemptedInput.current && (expired || !saved || !receipt || Boolean(preview.blockers.length) || (!preview.totals.unitsToRemove && !preview.resellerRetirement?.units && !preview.resellerPortalCancellation?.orders) || confirmation !== "REINICIAR STOCK DISPONIBLE"))} onClick={() => void run("apply", apply)}>{busy === "apply" ? "Procesando..." : attemptedInput.current ? "Reintentar la misma confirmacion" : "Reiniciar solo disponibles"}</button>
    </div> : null}
    {result ? <p role="status">Reinicio completado: {result.unitsRemoved} unidades retiradas; {result.protectedUnits} reservadas conservadas. Ordenes directas y precios intactos.{result.retiredResellerAssignments !== undefined ? ` Se dieron de baja ${result.retiredResellerAssignments} asignaciones (${result.retiredResellerUnits} unidades).` : ""}{result.cancelledResellerPortalOrders !== undefined ? ` Se cancelaron ${result.cancelledResellerPortalOrders} pedidos pendientes del antiguo portal.` : ""}</p> : null}
    {busy ? <p role="status">Procesando. Espera a que termine.</p> : null}
    {error ? <p role="alert" className="field-error">{error}</p> : null}
  </section>;
}
