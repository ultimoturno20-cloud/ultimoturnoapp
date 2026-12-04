import React, { useRef, useState } from "react";
import type { PackageLabelsDocument } from "@ultimoturno/domain";
import { createPackageLabelsPdf } from "./claim-labels.js";
import "./pending-order-labels.css";
export function PendingOrderLabelsButton({ load }: { load: () => Promise<PackageLabelsDocument> }) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function download() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const data = await load();
      if (!data.buyers.length) { setMessage("No hay órdenes con estado Pendiente para generar etiquetas."); return; }
      const bytes = await createPackageLabelsPdf(data);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url; link.download = "ordenes-pendientes-etiquetas-A4.pdf";
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMessage(data.buyers.length + (data.buyers.length === 1 ? " comprador" : " compradores") + " en el PDF, con sus órdenes pendientes agrupadas. Imprimí en A4 al 100% / tamaño real (6 cm).");
    } catch (next) { setError(next instanceof Error ? next.message : "No se pudieron generar las etiquetas. Volvé a intentar."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="pending-order-labels-action">
    <button className="secondary-action" type="button" disabled={busy} title="Todas las órdenes con estado Pendiente, agrupadas por comprador. No depende del tablero, la búsqueda ni los filtros." onClick={() => void download()}>{busy ? "Generando etiquetas..." : "Etiquetas de pendientes"}</button>
    {message ? <span role="status">{message}</span> : null}
    {error ? <span role="alert" className="field-error">{error}</span> : null}
  </div>;
}
