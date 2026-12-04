import React, { useRef, useState } from "react";
import "./closed-claim-downloads.css";
export type ClaimDownloadKind = "leftovers" | "labels";
export type ClaimDownloadAction = (claimId: string, kind: ClaimDownloadKind) => Promise<string>;
export function ClosedClaimDownloads({ claims, onDownload, title = "Historial de claims", collapsible = true }: {
  claims: Array<{ id: string; name: string; status: string; closedAt?: string; cards?: number; buyers?: number; totalArs?: number; totalUsd?: number }>;
  onDownload: ClaimDownloadAction; title?: string; collapsible?: boolean;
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
  const content = <>
    <p className="closed-claim-description">Las sobrantes corresponden al momento del cierre. Etiquetas en PDF A4: ancho de 6 cm, imprimir al 100% / tamaño real.</p>
    <div className="closed-claim-list" tabIndex={claims.length ? 0 : undefined} role="region" aria-label="Claims anteriores">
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
    </div>
    {feedback ? <p role="status">{feedback}</p> : null}
    {error ? <p role="alert" className="field-error">{error}</p> : null}
  </>;
  return <section className={`panel closed-claim-downloads${collapsible ? " is-collapsible" : ""}`} aria-label={title}>
    {collapsible ? <details>
      <summary>
        <span className="closed-claim-summary-title"><h3>{title}</h3><span className="closed-claim-count">{claims.length}</span></span>
        <span className="closed-claim-disclosure"><span className="when-closed">Ver historial</span><span className="when-open">Ocultar</span><span className="closed-claim-chevron" aria-hidden="true" /></span>
      </summary>
      <div className="closed-claim-content">{content}</div>
    </details> : <><h3>{title}</h3>{content}</>}
  </section>;
}
