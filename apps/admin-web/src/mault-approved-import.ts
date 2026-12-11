import { type MaultCopyView, type MaultPricedIntakePreview, type MaultPricedIntakeReceipt, type MaultSyncConfig } from "@ultimoturno/domain";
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
  if (!read.complete || stopped()) return { imported: 0, repeated: 0, stopped: true, preview: null };
  const status = await request<Status>("/integrations/mault/status"); policy(status);
  if (!status.baselineComplete || status.morePages) throw Error("La lectura cambió. Volvé a importar para completar el listado antes de cargar stock.");
  const candidates: MaultCopyView[] = [], seen = new Set<string>(); let offset = 0, expectedTotal: number | null = null;
  for (;;) {
    if (stopped()) return { imported: 0, repeated: 0, stopped: true, preview: null };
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
  if (!candidates.length) return { imported: 0, repeated: 0, stopped: false, preview: null };
  if (candidates.length > 3) throw Error("Hay más de tres copias nuevas aprobadas. Esta prueba admite hasta tres y no cargó ninguna.");
  if (stopped()) return { imported: 0, repeated: 0, stopped: true, preview: null };
  progress("Buscando las imágenes y calculando los precios con las reglas de UT…");
  const copyIds = candidates.map(row => row.copyId);
  const preview = await request<MaultPricedIntakePreview>("/integrations/mault/priced/preview", { method: "POST", body: { copyIds } });
  if (preview.lines.length !== copyIds.length || new Set(preview.lines.map(line => line.copyId)).size !== copyIds.length
    || preview.lines.some(line => !copyIds.includes(line.copyId)) || !preview.previewId || !/^[a-f0-9]{64}$/.test(preview.snapshotHash))
    throw Error("La revisión no corresponde al lote. No se cargó stock.");
  const checked = { ...preview, lines: preview.lines.map(line => ({ ...line, reasons: [...line.reasons,
    ...(!line.salePrice || !Number.isFinite(line.salePrice.priceArs) || line.salePrice.priceArs <= 0
      || !Number.isFinite(line.salePrice.priceUsd) || line.salePrice.priceUsd < 0 ? ["Falta un precio válido calculado por UT."] : []),
    ...(!["create", "increase"].includes(line.action) ? ["La copia requiere revisión."] : [])] })) };
  if (!checked.canApply || checked.lines.some(line => line.reasons.length)) return { imported: 0, repeated: 0, stopped: false, preview: { ...checked, canApply: false } };
  if (stopped()) return { imported: 0, repeated: 0, stopped: true, preview: null };
  const finalStatus = await request<Status>("/integrations/mault/status"); policy(finalStatus);
  if (!finalStatus.baselineComplete || finalStatus.morePages) throw Error("La lectura cambió. No se cargó stock; completá el listado antes de volver a importar.");
  if (stopped()) return { imported: 0, repeated: 0, stopped: true, preview: null };
  progress("Guardando las copias nuevas y sus precios de UT…", true);
  // No automatic retry after an unknown result. The server rechecks source,
  // identity, images and price. Actor-bound previews and receipts prevent a
  // changed quote or duplicate intake, without another source confirmation.
  const result = await request<MaultPricedIntakeReceipt>("/integrations/mault/priced/apply", { method: "POST", body: {
    previewId: preview.previewId, snapshotHash: preview.snapshotHash, requestId: crypto.randomUUID()
  } });
  return { ...result, stopped: false, preview };
}
