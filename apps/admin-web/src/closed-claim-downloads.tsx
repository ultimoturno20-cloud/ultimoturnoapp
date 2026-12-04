import React, { useRef, useState } from "react";
import "./closed-claim-downloads.css";
export type ClaimDownloadKind = "leftovers" | "labels";
export type ClaimDownloadAction = (claimId: string, kind: ClaimDownloadKind) => Promise<string>;
export function ClosedClaimDownloads({ claims, onDownload, title = "Historial de claims" }: {
  claims: Array<{ id: string; name: string; status: string; closedAt?: string; cards?: number; buyers?: number; totalArs?: number; totalUsd?: number }>;
  onDownload: ClaimDownloadAction; title?: string;
}) {
  const lock = useRef(false);
  const [busy, setBusy] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  async function download(id: string, kind: ClaimDownloadKind) {
    if (lock.current) return;
    lock.current = true; setBusy(id + kind); setError(""); setFeedback("");
    try { setFeedback(await onDownload(id, kind)); }
    catch (next) { setError(next instanceof Error ? next.message : "No se pudo descargar. Volve a intentar."); }
    finally { lock.current = false; setBusy(""); }
  }
  return <section className="panel closed-claim-downloads" aria-label={title}>
    <h3>{title}</h3>
    <p>Las sobrantes corresponden al momento del cierre. Etiquetas en PDF A4: ancho de 6 cm, imprimir al 100% / tamaño real.</p>
    {claims.length ? claims.map(claim => <article key={claim.id}>
      <div><strong>{claim.name}</strong>{claim.closedAt ? <small>{new Date(claim.closedAt).toLocaleString("es-AR")}</small> : null}
        {claim.cards !== undefined ? <small>{claim.cards} cartas - {claim.buyers} compradores</small> : null}
        {claim.totalArs !== undefined ? <small>ARS $ {claim.totalArs.toLocaleString("es-AR")} / USD $ {(claim.totalUsd || 0).toLocaleString("es-AR")}</small> : null}
      </div>
      {claim.status === "closed" ? <div className="closed-claim-actions">
        <button type="button" className="secondary-action" disabled={Boolean(busy)} onClick={() => void download(claim.id, "leftovers")}>{busy === claim.id + "leftovers" ? "Generando imagenes..." : "Descargar sobrantes"}</button>
        <button type="button" className="secondary-action" disabled={Boolean(busy)} onClick={() => void download(claim.id, "labels")}>{busy === claim.id + "labels" ? "Generando PDF..." : "Etiquetas PDF"}</button>
      </div> : <small>Claim cancelado</small>}
    </article>) : <p>Todavia no hay claims cerrados.</p>}
    {feedback ? <p role="status">{feedback}</p> : null}
    {error ? <p role="alert" className="field-error">{error}</p> : null}
  </section>;
}
