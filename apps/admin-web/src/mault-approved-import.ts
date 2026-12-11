import { maultCopyFingerprint, type MaultCopyView, type MaultSamplePreview, type MaultSyncConfig } from "@ultimoturno/domain";
import type { ApiOptions } from "./admin-api.js";
import { readAllMault } from "./mault-reading.js";

type Request = <T>(path: string, options?: ApiOptions) => Promise<T>;
type Status = { configured: boolean; config: MaultSyncConfig; baselineComplete: boolean; morePages: boolean };
type Page = { copies: MaultCopyView[]; totals: Record<string, number>; offset: number; limit: number };
const approved = (row: MaultCopyView) => !row.appliedAt && ["pending", "ready", "review"].includes(row.status)
  && row.copy.reviewed && !row.copy.needsReview;
function policy(status: Status) {
  if (!status.configured || !status.config.enabled) throw Error("Primero completá la conexión con Mault.");
  if (status.config.autoImport) throw Error("La importación automática debe seguir apagada para esta carga manual.");
  if (!status.config.acceptRecordedCondition || !status.config.requireReviewed) throw Error("En Conexión y colecciones, habilitá usar la condición de Mault y exigir su aprobación. Es una preferencia que se guarda una sola vez.");
}

/** One explicit manual action. Historical copies and already-imported receipts
 * are never selected. The pilot remains an atomic batch of at most three. */
export async function importApprovedMault(request: Request, progress: (message: string, committing?: boolean) => void, stopped: () => boolean) {
  policy(await request<Status>("/integrations/mault/status"));
  const read = await readAllMault(request, (_pages, copies) => progress(`${copies} copias recibidas de Mault. Revisando el listado…`), stopped);
  if (!read.complete || stopped()) return { imported: 0, repeated: 0, stopped: true, sample: null };
  const status = await request<Status>("/integrations/mault/status"); policy(status);
  if (!status.baselineComplete || status.morePages) throw Error("La lectura cambió. Volvé a importar para completar el listado antes de cargar stock.");
  const candidates: MaultCopyView[] = [], seen = new Set<string>(); let offset = 0, expectedTotal: number | null = null;
  for (;;) {
    if (stopped()) return { imported: 0, repeated: 0, stopped: true, sample: null };
    const page = await request<Page>(`/integrations/mault/preview?status=all&offset=${offset}`);
    const counts = Object.values(page.totals);
    const total = counts.reduce((sum, value) => sum + value, 0);
    if (!counts.every(n => Number.isSafeInteger(n) && n >= 0) || !Number.isSafeInteger(total)
      || (expectedTotal !== null && total !== expectedTotal) || page.offset !== offset || page.limit !== 50
      || page.copies.length !== Math.min(50, Math.max(0, total - offset))) throw Error("El listado cambió durante la lectura. Actualizalo antes de importar.");
    expectedTotal = total;
    for (const row of page.copies) {
      if (seen.has(row.copyId)) throw Error("El listado cambió durante la lectura. Actualizalo antes de importar.");
      seen.add(row.copyId); if (approved(row)) candidates.push(row);
    }
    if (offset + page.limit >= total) break;
    offset += page.limit;
  }
  if (!candidates.length) return { imported: 0, repeated: 0, stopped: false, sample: null };
  if (candidates.length > 3) throw Error("Hay más de tres copias nuevas aprobadas. Esta prueba admite hasta tres y no cargó ninguna.");
  if (stopped()) return { imported: 0, repeated: 0, stopped: true, sample: null };
  progress("Comprobando las coincidencias, imágenes y precios existentes…");
  const copyIds = candidates.map(row => row.copyId);
  // false deliberately: condition comes from the saved source policy, rather
  // than claiming another physical inspection happened in UltimoTurno.
  const sample = await request<MaultSamplePreview>("/integrations/mault/sample", { method: "POST", body: { copyIds, conditionConfirmed: false } });
  if (sample.lines.length !== copyIds.length || new Set(sample.lines.map(line => line.copy.copyId)).size !== copyIds.length
    || sample.lines.some(line => !copyIds.includes(line.copy.copyId))) throw Error("La revisión no corresponde al lote. No se cargó stock.");
  const checked = { ...sample, lines: sample.lines.map(line => ({ ...line, reasons: [...line.reasons,
    ...(!approved(line.copy) ? ["La copia ya no está nueva y aprobada en Mault."] : []),
    ...(typeof line.priceArs !== "number" || !Number.isFinite(line.priceArs) || line.priceArs < 0 ? ["Falta un precio de venta existente."] : [])] })) };
  if (!checked.canApply || checked.lines.some(line => !line.inventoryItemId || line.reasons.length)) return { imported: 0, repeated: 0, stopped: false, sample: { ...checked, canApply: false } };
  if (stopped()) return { imported: 0, repeated: 0, stopped: true, sample: null };
  const finalStatus = await request<Status>("/integrations/mault/status"); policy(finalStatus);
  if (!finalStatus.baselineComplete || finalStatus.morePages) throw Error("La lectura cambió. No se cargó stock; completá el listado antes de volver a importar.");
  if (stopped()) return { imported: 0, repeated: 0, stopped: true, sample: null };
  progress("Sumando las copias nuevas al stock. Esperá la confirmación…", true);
  // No automatic retry after an unknown result. The server rechecks source,
  // identity, images and price, and the copy receipt prevents duplicate intake.
  const result = await request<{ imported: number; repeated: number }>("/integrations/mault/sample/apply", { method: "POST", body: {
    copyIds, conditionConfirmed: false, confirmNotCounted: true,
    expected: sample.lines.map(line => ({ copyId: line.copy.copyId, fingerprint: maultCopyFingerprint(line.copy.copy), inventoryItemId: line.inventoryItemId }))
  } });
  return { ...result, stopped: false, sample: null };
}
