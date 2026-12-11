import type { PGlite } from "@electric-sql/pglite";
import { normalizeMaultCopy } from "@ultimoturno/domain";
import { inventoryTransaction, type AuthenticatedUser } from "./index.js";
import { requireMaultAdmin, stageMaultPage, type MaultConnection } from "./mault-intake.js";

const prefix = "mault-full-read-v1:";
type Checkpoint = { nextPage: string; seenIds: string[]; pages: string[]; watermark: string; savedAt: string };
export function maultFullReadCheckpoint(value: string | null): (Checkpoint & { expired: boolean }) | null {
  if (!value?.startsWith(prefix)) return null; // Legacy incremental cursor.
  const state = JSON.parse(value.slice(prefix.length)) as Checkpoint;
  if (!state || typeof state.nextPage !== "string" || !Array.isArray(state.seenIds)
    || state.seenIds.some(id => typeof id !== "string" || !id || id.length > 200)
    || !Array.isArray(state.pages) || state.pages.some(page => typeof page !== "string")
    || !Number.isFinite(Date.parse(state.watermark)) || !Number.isFinite(Date.parse(state.savedAt))) throw new Error("El avance de la lectura Mault es invalido.");
  return { ...state, expired: Date.now() - Date.parse(state.savedAt) > 5 * 60000 };
}

/** Full inventory reads reuse the existing next_page checkpoint. Missing copies
 * are hidden only after every page succeeds; receipts and physical stock stay.
 * No removal is inferred from an incremental response or a failed request. */
export async function reconcileMaultReadPage(db: PGlite, actor: AuthenticatedUser, token: string,
  expectedCursor: string | null, page: { cards: unknown[]; nextPage: string | null; nextSince: string }, resume: boolean) {
  requireMaultAdmin(actor);
  return inventoryTransaction(db, async tx => {
    const connection = (await tx.query<MaultConnection>(`select * from mault_connections
      where business_id=$1 and lease_token=$2 and lease_until>clock_timestamp() for update`, [actor.businessId, token])).rows[0];
    if (!connection || connection.next_page !== expectedCursor) throw Object.assign(new Error("La lectura Mault cambio. Actualiza y reintenta."), { statusCode: 409 });
    const checkpointState = maultFullReadCheckpoint(connection.next_page);
    // The caller decides restart/resume BEFORE fetching the page. Recomputing
    // expiry here could discard earlier pages while committing a final page.
    if (resume && !checkpointState) throw Object.assign(new Error("El avance Mault cambio durante la lectura."), { statusCode: 409 });
    const previous = resume ? checkpointState : null;
    if (page.nextPage && previous?.pages.includes(page.nextPage)) throw new Error("Mault repitio una pagina; el listado anterior se conserva.");
    const selected = new Set(connection.config.collections.map(c => c.id));
    const seenIds = [...new Set([...(previous?.seenIds || []), ...page.cards.map(normalizeMaultCopy)
      .filter(copy => selected.has(copy.collectionId)).map(copy => copy.copyId)])];
    const staged = await stageMaultPage(tx, actor, token, page, false);
    const watermark = previous && Date.parse(previous.watermark) < Date.parse(page.nextSince) ? previous.watermark : page.nextSince;
    if (!page.nextPage) {
      // Keep applied_at, imported_fingerprint, inventory_item_id, images and
      // other review reasons intact, including when the same ID reappears.
      await tx.query(`update mault_copies set reasons=case when copy_id=any($2::text[])
          then reasons-'source_missing' else reasons||'["source_missing"]'::jsonb end,updated_at=clock_timestamp()
        where business_id=$1 and ((copy_id=any($2::text[]) and reasons @> '["source_missing"]'::jsonb)
          or (not(copy_id=any($2::text[])) and not(reasons @> '["source_missing"]'::jsonb)))`, [actor.businessId, seenIds]);
    }
    const checkpoint = page.nextPage ? prefix + JSON.stringify({ nextPage: page.nextPage, seenIds,
      pages: [...(previous?.pages || []), page.nextPage], watermark, savedAt: new Date().toISOString() } satisfies Checkpoint) : null;
    await tx.query(`update mault_connections set next_page=$3,cycle_watermark=$4,
      watermark=case when $3::text is null then $5 else watermark end,
      baseline_complete=case when $3::text is null then true else baseline_complete end,last_sync_at=clock_timestamp()
      where business_id=$1 and lease_token=$2`, [actor.businessId, token, checkpoint, page.nextPage ? watermark : null, watermark]);
    return { staged: staged.staged, more: Boolean(page.nextPage), imported: 0 as const };
  });
}
