import { useEffect, useRef, useState } from "react";
import { defaultMaultSyncConfig, inventoryTags, maultCopyFingerprint, type MaultSyncConfig, type MaultCopyView, type MaultSamplePreview } from "@ultimoturno/domain";
import type { ApiOptions } from "./admin-api.js";
import { readAllMault } from "./mault-reading.js";
import "./mault-panel.css";

type Status = { configured: boolean; config: MaultSyncConfig; version: number; baselineComplete: boolean; lastSyncAt: string | null; morePages: boolean; totals: Record<string, number> };
type Page = { copies: MaultCopyView[]; totals: Record<string, number>; offset: number; limit: number };
type Request = <T>(path: string, options?: ApiOptions) => Promise<T>;
const labels: Record<string, string> = { baseline: "Histórico", pending: "Pendiente", ready: "Preparada", review: "Revisar", imported: "Ingresada" };
const reasonLabel = (reason: string) => ({ source_approval_required: "Falta aprobar la carta en Mault.", source_storage_required: "Falta asignar una ubicación en Mault.",
  condition_confirmation_required: "Falta confirmar la condición física.", source_needs_review: "Mault pide revisar esta carta.",
  unsupported_game: "Juego no compatible.", collection_not_enabled: "Colección no habilitada.", unsupported_condition: "Condición no compatible.",
  unsupported_language: "Idioma no compatible.", incomplete_identity: "Faltan datos para identificar la carta.", stamp_not_reported: "Mault no informó la estampa.",
  unsupported_or_conflicting_finish: "Falta confirmar el acabado de esta impresión.", source_unavailable: "No se pudo consultar esta copia en Mault.",
  identity_changed_after_import: "La identidad cambió después del ingreso." }[reason] || reason);
export function MaultPanel({ request }: { request: Request }) {
  const [status, setStatus] = useState<Status | null>(null), [draft, setDraft] = useState(defaultMaultSyncConfig);
  const [version, setVersion] = useState(0), [page, setPage] = useState<Page | null>(null);
  const [collections, setCollections] = useState<Array<{ id: string; name: string }>>([]);
  const [filter, setFilter] = useState("all"), [offset, setOffset] = useState(0), [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [feedback, setFeedback] = useState("");
  const [condition, setCondition] = useState(false), [notCounted, setNotCounted] = useState(false);
  const [sample, setSample] = useState<MaultSamplePreview | null>(null);
  const [reading, setReading] = useState(false), [progress, setProgress] = useState("");
  const active = useRef(false), stopReading = useRef(false), mounted = useRef(true);
  const [tagTexts, setTagTexts] = useState<Record<string,string>>({});
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  async function refresh(loadDraft = false) {
    const result = await request<Status>("/integrations/mault/status"); setStatus(result);
    if (loadDraft) { setDraft(result.config); setVersion(result.version); setTagTexts({}); }
    setPage(await request<Page>(`/integrations/mault/preview?status=${filter}&offset=${offset}`));
  }
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; stopReading.current = true; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    void request<Status>("/integrations/mault/status", { signal: controller.signal }).then(result => {
      setStatus(result); setDraft(result.config); setVersion(result.version);
    }).catch(error => { if (!controller.signal.aborted) setFeedback(error instanceof Error ? error.message : "No se pudo consultar Mault."); });
    return () => controller.abort();
  }, [request]);
  useEffect(() => {
    const controller = new AbortController();
    setPage(null);
    void request<Page>(`/integrations/mault/preview?status=${filter}&offset=${offset}`, { signal: controller.signal }).then(setPage)
      .catch(error => { if (!controller.signal.aborted) setFeedback(error instanceof Error ? error.message : "No se pudo cargar la página."); });
    return () => controller.abort();
  }, [filter, offset, request]);
  async function act(action: () => Promise<void>) {
    if (active.current) return; active.current = true; setBusy(true); setFeedback(""); setSample(null); setNotCounted(false);
    try { await action(); } catch (error) { setFeedback(error instanceof Error ? error.message.replace(/^(GET|PUT|POST) .+ -> \d+: /, "") : "No se pudo completar. Recargá para comprobar el estado."); }
    finally { active.current = false; if (mounted.current) setBusy(false); }
  }
  async function readEverything() {
    stopReading.current = false; setReading(true); setProgress("Iniciando lectura…");
    try {
      const result = await readAllMault(request, (pages, copies) => {
        if (mounted.current) setProgress(`${pages} página(s) leídas · ${copies} copias revisadas en esta lectura.`);
      }, () => stopReading.current);
      if (mounted.current) {
        await refresh();
        setFeedback(result.complete ? "Lectura completa. No se sumó stock ni se cambiaron precios. Ya podés elegir hasta tres cartas de Mault." : "Lectura detenida. El avance quedó guardado; Leer todo Mault continúa desde ahí.");
      }
    } finally { if (mounted.current) setReading(false); }
  }
  const money = (value: number | null, currency: string) => value == null ? "Sin precio" : new Intl.NumberFormat("es-AR", { style: "currency", currency }).format(value);
  const total = page ? filter === "all" ? Object.values(page.totals).reduce((a,b) => a+b,0) : page.totals[filter] || 0 : 0;
  return <section className="panel mault-panel" aria-label="Integración Mault">
    <div className="section-heading"><div><h3>Mault · ingreso de cartas</h3><p>{status?.configured ? "Conexión configurada" : "Conexión pendiente de configurar"}</p></div>
      <button type="button" className="secondary-action" disabled={busy} onClick={() => void act(() => refresh())}>Actualizar Mault</button></div>
    <p>Leé todas las cartas de Mault, elegí hasta tres y revisá la muestra antes de sumarla al inventario. Los precios existentes se conservan.</p>
    {feedback && <p className="mault-feedback" role="status">{feedback}</p>}
    {!status && <p>Cargando conexión…</p>}
    {status && <>
      <details><summary>Configurar conexión y colecciones</summary>
        <form onSubmit={event => { event.preventDefault(); void act(async () => {
          await request("/integrations/mault/config", { method: "PUT", body: { version, config: draft } });
          await refresh(true); setFeedback("Configuración guardada.");
        }); }}><fieldset disabled={busy}>
          <div className="mault-options">{([
            ["enabled", "Habilitar lectura de Mault"], ["autoImport", "Ingresar automáticamente copias nuevas preparadas"],
            ["requireReviewed", "Exigir aprobación en Mault"], ["requireStorage", "Exigir ubicación en storage"],
            ["acceptRecordedCondition", "Acepto la condición registrada en Mault (puede ser NM por defecto)"],
          ] as const).map(([key, label]) => <label className="mault-check" key={key}><input type="checkbox" checked={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.checked })}/>{label}</label>)}</div>
          <label>Precio único ARS para cartas nuevas (opcional)<input type="number" min={800} step={100} value={draft.newItemPriceArs ?? ""}
            onChange={event => setDraft({ ...draft, newItemPriceArs: event.target.value ? Number(event.target.value) : null })}/></label>
          <p>Solo completalo si querés ese mismo precio para todas las cartas nuevas. Si queda vacío, se conservan los precios existentes y las nuevas necesitan revisión.</p>
          <button type="button" className="secondary-action" disabled={!status.configured} onClick={() => void act(async () => {
            setCollections((await request<{ collections: Array<{ id: string; name: string }> }>("/integrations/mault/collections")).collections);
          })}>Consultar colecciones</button>
          <div className="mault-collections">{[...collections, ...draft.collections.filter(c => !collections.some(v => v.id === c.id)).map(c => ({ id: c.id, name: c.label }))].map(c => {
            const rule = draft.collections.find(r => r.id === c.id);
            return <div key={c.id}><label className="mault-check"><input type="checkbox" checked={Boolean(rule)} onChange={event => setDraft({ ...draft,
              collections: event.target.checked ? [...draft.collections, { id: c.id, label: c.name, tags: [c.name.toLowerCase()] }] : draft.collections.filter(r => r.id !== c.id) })}/>{c.name}</label>
              {rule && <label>Etiquetas para {c.name}<input value={tagTexts[c.id] ?? rule.tags.join(", ")} onChange={event => { const text = event.target.value;
                setTagTexts(previous => ({ ...previous, [c.id]: text })); setDraft({ ...draft, collections: draft.collections.map(r => r.id === c.id ? { ...r, tags: inventoryTags(text) } : r) }); }}/></label>}</div>;
          })}</div>
          <button type="submit" className="primary-action">Guardar Mault</button>
          <button type="button" className="secondary-action" onClick={() => void act(() => refresh(true))}>Descartar cambios</button>
        </fieldset></form>
      </details>
      <p><strong>Importación automática: {status.config.autoImport ? "activada" : "apagada"}.</strong> Leer todo Mault solo actualiza la lista para revisar.</p>
      <div className="mault-step">
        <h4>1. Leer las cartas de Mault</h4>
        <div className="mault-toolbar"><button type="button" className="primary-action" disabled={busy || !status.configured || !status.config.enabled} onClick={() => void act(readEverything)}>
          {reading ? "Leyendo Mault…" : "Leer todo Mault"}</button>
          {reading && <button type="button" className="secondary-action" onClick={() => { stopReading.current = true; setProgress(previous => previous + " Deteniendo al finalizar la página actual…"); }}>Detener lectura</button>}
        </div>
        {!status.config.enabled && <p>Habilitá la lectura en Configurar conexión y colecciones para empezar. La importación automática puede seguir apagada.</p>}
        {progress && <p role="status" aria-live="polite">{progress}</p>}
        <p>{status.baselineComplete && !status.morePages ? "Primera lectura completa." : "Falta completar la lectura inicial o hay páginas pendientes."} La lectura guarda su avance y no suma el histórico al stock.</p>
      </div>
      <div className="mault-summary">{Object.entries(status.totals).map(([key, count]) => <span key={key}>{labels[key] || key}: <strong>{count}</strong></span>)}</div>
      <h4>2. Elegir hasta tres cartas que ya están en Mault</h4>
      <div className="mault-toolbar">
        <label>Mostrar<select disabled={busy} value={filter} onChange={event => { setFilter(event.target.value); setOffset(0); }}><option value="all">Todas</option>{Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </div>
      <p>{selected.length} de 3 seleccionadas. Podés elegir cartas del histórico sin volver a escanearlas.</p>
      <label className="mault-check"><input type="checkbox" disabled={busy} checked={condition} onChange={event => { setCondition(event.target.checked); setSample(null); setNotCounted(false); }}/>Revisé la condición física de las cartas seleccionadas</label>
      {status.config.autoImport && <p>Apagá la importación automática en la configuración antes de preparar una muestra.</p>}
      <div className="mault-toolbar"><button type="button" className="primary-action" disabled={busy || !selected.length || !condition || !status.configured || !status.config.enabled || !status.baselineComplete || status.morePages || status.config.autoImport} onClick={() => void act(async () => {
        const result = await request<MaultSamplePreview>("/integrations/mault/sample", { method: "POST", body: { copyIds: selected, conditionConfirmed: condition } });
        await refresh(); setSample(result); setFeedback("Muestra revisada. Todavía no se sumó stock ni se cambiaron precios.");
      })}>Revisar muestra sin ingresar</button></div>
      {sample && <div className="mault-step" aria-label="Vista previa de la muestra"><h4>3. Revisar y confirmar la muestra</h4>
        <p>Solo se suman copias a cartas existentes. No se crean ni se modifican precios. Las cantidades se vuelven a comprobar al confirmar.</p>
        {sample.lines.map(line => <article className="mault-sample-line" key={line.copy.copyId}><strong>{line.copy.copy.name}</strong>
          <p>{line.copy.copy.setName || line.copy.copy.setCode} · #{line.copy.copy.number} · {line.copy.copy.language} · {line.copy.copy.condition} · {line.copy.copy.sourceFoilType || "Normal"}{line.copy.copy.stamp ? ` · ${line.copy.copy.stamp}` : ""}</p>
          <p>Ubicación: {line.copy.copy.location?.name || "Sin ubicación"}</p>
          <p>Stock físico: {line.quantityBefore ?? "Sin coincidencia"} → {line.quantityAfter ?? "Pendiente"}</p>
          <p>Precio conservado: {money(line.priceArs, "ARS")} · {money(line.priceUsd, "USD")}</p>
          {line.reasons.map(reason => <p key={reason}>{reasonLabel(reason)}</p>)}</article>)}
        {sample.canApply && <><label className="mault-check"><input type="checkbox" disabled={busy} checked={notCounted} onChange={event => setNotCounted(event.target.checked)}/>Confirmo que estas copias todavía no están contabilizadas en el stock, aunque figuren en el histórico de Mault</label>
          <button type="button" className="primary-action" disabled={busy || !notCounted} onClick={() => void act(async () => {
            const result = await request<{ imported: number; repeated: number }>("/integrations/mault/sample/apply", { method: "POST", body: { copyIds: sample.lines.map(line => line.copy.copyId), conditionConfirmed: condition, confirmNotCounted: notCounted,
              expected: sample.lines.map(line => ({copyId:line.copy.copyId,fingerprint:maultCopyFingerprint(line.copy.copy),inventoryItemId:line.inventoryItemId})) } });
            setSelected([]); setCondition(false); await refresh(); setFeedback(`${result.imported} copia(s) sumadas; ${result.repeated} ya estaban ingresadas. Precios conservados e importación automática sin cambios.`);
          })}>Confirmar ingreso de la muestra ({sample.lines.length})</button></>}
      </div>}
      {!page && <p>Cargando copias…</p>}
      <div className="mault-copy-list">{page?.copies.map(row => <article key={row.copyId}>
        <label className="mault-check"><input type="checkbox" aria-label={`Seleccionar ${row.copy.name}`} checked={selected.includes(row.copyId)} disabled={busy || Boolean(row.appliedAt) || (!selected.includes(row.copyId) && selected.length >= 3)}
          onChange={event => { setSample(null); setNotCounted(false); setSelected(previous => event.target.checked ? [...previous, row.copyId] : previous.filter(id => id !== row.copyId)); }}/>
          <strong>{row.copy.name}</strong></label>
        <div className="mault-copy-detail">{row.resolved && !failedImages.has(row.resolved.imageUrl) ? <img loading="lazy" src={row.resolved.imageUrl} alt={`${row.copy.name} · ${row.copy.language}`} onError={() => setFailedImages(previous => new Set([...previous, row.resolved!.imageUrl]))}/> : <span className="mault-no-image">{row.resolved ? "No se pudo cargar la imagen" : "Imagen pendiente"}</span>}
          <div><p>{row.copy.setName || row.copy.setCode} · {row.copy.number}</p><p>{row.copy.language} · {row.copy.condition} · {row.copy.sourceFoilType || "Normal"}{row.copy.stamp ? ` · ${row.copy.stamp}` : ""}</p>
            <p>Etiquetas de colección: {status.config.collections.find(c => c.id === row.copy.collectionId)?.tags.join(", ") || "Colección no habilitada"}</p>
            <p>{row.copy.location ? `${row.copy.location.name} · posición ${row.copy.location.position ?? "—"}` : "Sin storage"}</p>
            <p><strong>{labels[row.status] || row.status}</strong>{row.reasons.length ? ` · ${row.reasons.map(reason => ({ source_approval_required: "Falta aprobar en Mault", source_storage_required: "Falta asignar storage", condition_confirmation_required: "Falta confirmar condición", source_needs_review: "Mault pide revisión", unsupported_game: "Juego no compatible", import_requires_review: "Revisar precio o datos antes de ingresar", stamp_not_reported: "Mault no informó la estampa", collection_not_enabled: "Colección no habilitada", source_unavailable: "No se pudo consultar esta copia en Mault", identity_changed_after_import: "La identidad cambió después del ingreso" }[reason] || reason)).join(", ")}` : ""}</p></div>
        </div>
        {!row.appliedAt && <MaultManualImage row={row} request={request} busy={busy} act={act} refresh={() => refresh()}/>}
      </article>)}</div>
      {page && !page.copies.length && <p>No hay copias en esta vista.</p>}
      <div className="mault-toolbar"><button type="button" className="secondary-action" disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Anterior</button>
        <span>{total ? `${offset + 1}–${Math.min(offset + 50, total)} de ${total}` : "0 copias"}</span>
        <button type="button" className="secondary-action" disabled={busy || offset + 50 >= total} onClick={() => setOffset(offset + 50)}>Siguiente</button></div>
    </>}
  </section>;
}

function MaultManualImage({ row, request, busy, act, refresh }: { row: MaultCopyView; request: Request; busy: boolean; act: (action: () => Promise<void>) => Promise<void>; refresh: () => Promise<void> }) {
  const [url, setUrl] = useState(""), [confirmed, setConfirmed] = useState(false);
  return <details><summary>Confirmar imagen manualmente</summary><label>URL de imagen del idioma correcto<input type="url" value={url} onChange={event => setUrl(event.target.value)}/></label>
    <label className="mault-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>Verifiqué edición, idioma, acabado y estampa de esta imagen</label>
    <button type="button" className="secondary-action" disabled={busy || !url || !confirmed} onClick={() => void act(async () => {
      await request("/integrations/mault/verify-image", { method: "POST", body: { copyId: row.copyId, imageUrl: url, confirmIdentity: true, stamp: row.copy.stamp } });
      setConfirmed(false); await refresh();
    })}>Confirmar imagen</button></details>;
}
