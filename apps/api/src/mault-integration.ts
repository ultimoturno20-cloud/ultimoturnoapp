import type { PGlite } from "@electric-sql/pglite";
import { getMaultConnection, saveMaultConnection, claimMaultLease, releaseMaultLease, stageMaultPage, listMaultCopies, listMaultQueue, maultFullReadCheckpoint, reconcileMaultReadPage,
  recordMaultResolution, maultPolicyReasons, applyMaultCopies, previewMaultSample, saveMaultCopyImage, requireMaultAdmin, inventoryTransaction, refreshMaultPriceReferences,
  previewMaultPricedIntake, applyMaultPricedIntake, getMaultPricedPreviewIds, getMaultPricedReceipt, type AuthenticatedUser } from "@ultimoturno/db";
import { maultCopyFingerprint, maultResolvedImageMatches, maultImageTextKey, normalizeMaultCopy, type MaultCopyView, type MaultImageResult, type MaultPricedIntakeApplyInput } from "@ultimoturno/domain";
import { maultSource, resolveMaultImage, verifyMaultImage } from "./mault-source.js";

type PrivateSource = { baseUrl: string; apiKey: string };
function fail(message: string, statusCode = 400): never { throw Object.assign(new Error(message), { statusCode }); }
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("Solicitud Mault invalida.");
  return value as Record<string, unknown>;
};
function sampleInput(input: unknown, applying = false) {
  const body = object(input);
  if (Object.keys(body).some(k => !["copyIds", "conditionConfirmed", ...(applying ? ["confirmNotCounted", "expected"] : [])].includes(k))
    || !Array.isArray(body.copyIds) || !body.copyIds.length || body.copyIds.length > 3
    || body.copyIds.some(id => typeof id !== "string" || !id || id.length > 200)
    || new Set(body.copyIds).size !== body.copyIds.length || typeof body.conditionConfirmed !== "boolean") fail("Selecciona entre una y tres copias distintas y revisa su condicion.");
  if (applying && body.confirmNotCounted !== true) fail("Confirma que estas copias todavia no estan contabilizadas en el stock.");
  const ids = body.copyIds as string[];
  if (applying && (!Array.isArray(body.expected) || body.expected.length !== body.copyIds.length || new Set(body.expected.map(e => e?.copyId)).size !== body.copyIds.length
    || body.expected.some(e => !e || typeof e !== "object" || !ids.includes(e.copyId) || typeof e.fingerprint !== "string" || !e.fingerprint || e.fingerprint.length > 5000
      || typeof e.inventoryItemId !== "string" || !/^[0-9a-f-]{36}$/i.test(e.inventoryItemId)))) fail("Vuelve a revisar la muestra antes de confirmarla.");
  return body as { copyIds: string[]; conditionConfirmed: boolean; confirmNotCounted?: boolean; expected?: Array<{copyId:string;fingerprint:string;inventoryItemId:string}> };
}
export function maultService(db: PGlite, actor: AuthenticatedUser, source: PrivateSource | null,
  { fetcher = fetch, invalidate = () => {}, exchangeRate = async () => fail("No hay un tipo de cambio válido de UT.",503) }:
  { fetcher?: typeof fetch; invalidate?: () => void; exchangeRate?: () => Promise<number> } = {}) {
  requireMaultAdmin(actor);
  const client = () => source ? maultSource(source, fetcher) : fail("Mault no esta configurado para este negocio.", 503);
  async function prepare(row: MaultCopyView, conditionConfirmed: boolean, history: boolean) {
    if (row.status === "baseline" && !history) return { copyId: row.copyId, ready: false, reasons: ["history_confirmation_required"] };
    const { config } = await getMaultConnection(db, actor);
    const reasons = maultPolicyReasons(row.copy, config, conditionConfirmed);
    let resolved = row.resolved;
    if (!reasons.length) {
      try {
        if (resolved?.verifiedBy === "admin" && !maultResolvedImageMatches(row.copy,resolved)) throw new Error("Los datos cambiaron. Confirma nuevamente la imagen manual antes de cargar esta copia.");
        if (maultResolvedImageMatches(row.copy, resolved)) await verifyMaultImage(resolved.imageUrl, row.copy.sourceLanguage, fetcher);
        else resolved = await resolveMaultImage(row.copy, fetcher);
      } catch (error) { if (resolved?.verifiedBy !== "admin") resolved = null; reasons.push(error instanceof Error ? error.message : "Imagen pendiente de verificacion."); }
    }
    await recordMaultResolution(db, actor, row.copy, resolved, reasons, history, row.resolved);
    return { copyId: row.copyId, ready: !reasons.length && Boolean(resolved), reasons };
  }
  async function preparePriced(ids:string[],token:string) {
    const {config}=await getMaultConnection(db,actor);
    if(!config.enabled||config.autoImport||!config.acceptRecordedCondition||!config.requireReviewed)
      fail("Usá la aprobación y condición de Mault, con la importación automática apagada.",409);
    for(const id of ids) {
      const raw=await client().card(id),copy=normalizeMaultCopy(raw);
      if(copy.copyId!==id||!config.collections.some(c=>c.id===copy.collectionId))fail("La copia o su colección cambiaron en Mault.",409);
      await stageMaultPage(db,actor,token,{cards:[raw],nextPage:null,nextSince:new Date().toISOString()},false);
      const row=(await listMaultCopies(db,actor,{ids:[id]})).copies[0];
      if(!row)fail("La copia ya no está disponible. Volvé a traer el listado.",409);
      if(!row.appliedAt)await prepare(row,false,false);
    }
  }
  return {
    async pricedPreview(input:unknown) {
      const body=object(input);
      if(Object.keys(body).some(k=>k!=="copyIds")||!Array.isArray(body.copyIds)||!body.copyIds.length||body.copyIds.length>3
        ||new Set(body.copyIds).size!==body.copyIds.length||body.copyIds.some(id=>typeof id!=="string"||!id||id.length>200))fail("Seleccioná entre una y tres copias nuevas distintas.");
      const ids=body.copyIds as string[],rows=(await listMaultCopies(db,actor,{ids})).copies;
      if(rows.length!==ids.length)fail("Una copia no pertenece al negocio.",404);
      if(rows.some(row=>row.appliedAt||row.status==="baseline"))fail("Este botón solo carga copias nuevas, todavía no ingresadas.",409);
      const {token}=await claimMaultLease(db,actor);
      try {
        await preparePriced(ids,token);
        return await previewMaultPricedIntake(db,actor,ids,await exchangeRate(),token);
      } finally {await releaseMaultLease(db,actor,token);}
    },
    async pricedApply(input:unknown) {
      const body=object(input) as MaultPricedIntakeApplyInput;
      const previous=await getMaultPricedReceipt(db,actor,body);if(previous)return previous;
      const ids=await getMaultPricedPreviewIds(db,actor,body),{token}=await claimMaultLease(db,actor);
      try {
        await preparePriced(ids,token);
        return await applyMaultPricedIntake(db,actor,body,await exchangeRate(),token);
      } finally {invalidate();await releaseMaultLease(db,actor,token);}
    },
    async collections() { return { collections: await client().collections() }; },
    async status() { const connection = await getMaultConnection(db, actor); return { configured: Boolean(source), config: connection.config,
      version: connection.version, baselineComplete: connection.baseline_complete, lastSyncAt: connection.last_sync_at,
      morePages: Boolean(connection.next_page), totals: (await listMaultCopies(db, actor)).totals }; },
    async configure(input: unknown) {
      const body = object(input);
      if (Object.keys(body).some(k => !["version", "config"].includes(k))) fail("Solicitud Mault invalida.");
      return saveMaultConnection(db, actor, body.config, Number(body.version));
    },
    async preview(query: Record<string, unknown>) {
      return listMaultCopies(db, actor, { status: String(query.status || "all"), offset: Number(query.offset || 0) });
    },
    async resolveImage(input: unknown): Promise<MaultImageResult> {
      const body = object(input);
      if (Object.keys(body).some(k => k !== "copyId") || typeof body.copyId !== "string" || !body.copyId || body.copyId.length > 200) fail("Seleccion de imagen invalida.");
      const id = body.copyId;
      const getCopy = async () => (await listMaultCopies(db,actor,{ids:[id]})).copies[0];
      const row = await getCopy();
      if (!row) fail("La copia no pertenece al negocio.",404);
      if (row.appliedAt) return {copy:row,imageError:null};
      const provider = client();
      const {token,connection} = await claimMaultLease(db,actor);
      try {
        if (!connection.config.collections.some(c=>c.id===row.copy.collectionId)) fail("La coleccion no esta habilitada.",409);
        const current = normalizeMaultCopy(await provider.card(id));
        if (maultCopyFingerprint(current)!==maultCopyFingerprint(row.copy) || maultImageTextKey(current.name)!==maultImageTextKey(row.copy.name)
          || maultImageTextKey(current.setName)!==maultImageTextKey(row.copy.setName) || current.collectionId!==row.copy.collectionId) {
          return {copy:row,imageError:"Los datos cambiaron en Mault. Trae el listado para actualizar nombre, numero y expansion."};
        }
        if (row.resolved?.verifiedBy === "admin") {
          if (!maultResolvedImageMatches(row.copy,row.resolved)) return {copy:row,imageError:"Los datos cambiaron. Confirma nuevamente la imagen manual de esta copia."};
          try {await verifyMaultImage(row.resolved.imageUrl,row.copy.sourceLanguage,fetcher);return {copy:row,imageError:null};}
          catch(failure){return {copy:row,imageError:failure instanceof Error?failure.message:"No se pudo verificar la imagen manual."};}
        }
        try {
          const image = maultResolvedImageMatches(row.copy,row.resolved) ? {...row.resolved,imageUrl:await verifyMaultImage(row.resolved.imageUrl,row.copy.sourceLanguage,fetcher)} : await resolveMaultImage(row.copy,fetcher);
          await saveMaultCopyImage(db,actor,row.copy,image,token);
          return {copy:await getCopy(),imageError:null};
        } catch (failure) {
          return {copy:await getCopy(),imageError:failure instanceof Error?failure.message:"No se pudo vincular una imagen exacta."};
        }
      } finally {await releaseMaultLease(db,actor,token);}
    },
    async run(readOnly = false) {
      const provider = client();
      const { token, connection } = await claimMaultLease(db, actor);
      try {
        if (!connection.config.enabled) fail("La conexion Mault esta deshabilitada.", 409);
        const collections = await provider.collections();
        if (connection.config.collections.some(c => !collections.some(source => source.id === c.id))) fail("Una coleccion configurada no pertenece a la clave Mault.", 409);
        const fullRead = maultFullReadCheckpoint(connection.next_page);
        if (readOnly || fullRead) {
          const resume = Boolean(fullRead && !fullRead.expired);
          const page = await provider.page(resume ? fullRead!.nextPage : null, null);
          return await reconcileMaultReadPage(db, actor, token, connection.next_page, page, resume);
        }
        const page = await provider.page(connection.next_page, connection.watermark);
        const staged = await stageMaultPage(db, actor, token, page);
        const prepared = [];
        let imported = 0;
        for (const row of await listMaultQueue(db, actor)) {
          let current: unknown;
          try { current = await provider.card(row.copyId); }
          catch {
            await recordMaultResolution(db, actor, row.copy, row.resolved, ["source_unavailable"], false, row.resolved);
            prepared.push({ copyId: row.copyId, ready: false, reasons: ["source_unavailable"] });
            continue;
          }
          await stageMaultPage(db, actor, token, { cards: [current], nextPage: null, nextSince: new Date().toISOString() }, false);
          const fresh = (await listMaultCopies(db, actor, { ids: [row.copyId] })).copies[0];
          const normalized = normalizeMaultCopy(current);
          if (!connection.config.collections.some(c => c.id === normalized.collectionId)) {
            await recordMaultResolution(db, actor, row.copy, row.resolved, ["collection_not_enabled"], false, row.resolved); continue;
          }
          const result = await prepare(fresh, false, false); prepared.push(result);
          if (connection.config.autoImport && result.ready) {
            try { const receipt = await applyMaultCopies(db, actor, [row.copyId], { confirmHistory: false, conditionConfirmed: false, leaseToken: token }); imported += receipt.imported; }
            catch { const pending=(await listMaultCopies(db,actor,{ids:[row.copyId]})).copies[0];await recordMaultResolution(db, actor, pending.copy, pending.resolved, ["import_requires_review"],false,pending.resolved); }
            finally { invalidate(); }
          }
        }
        try { await refreshMaultPriceReferences(db,actor,token); } finally { invalidate(); }
        return { ...staged, prepared, imported };
      } finally { await releaseMaultLease(db, actor, token); }
    },
    async prepareSelection(input: unknown) {
      const body = object(input);
      if (Object.keys(body).some(k => !["copyIds", "conditionConfirmed"].includes(k)) || !Array.isArray(body.copyIds)
        || (body.conditionConfirmed !== undefined && typeof body.conditionConfirmed !== "boolean")) fail("Solicitud Mault invalida.");
      const rows = await listMaultCopies(db, actor, { ids: body.copyIds as string[] });
      if (rows.copies.length !== new Set(body.copyIds).size) fail("Una copia no pertenece al negocio.", 404);
      const { token, connection } = await claimMaultLease(db, actor);
      try {
        const prepared = [];
        for (const row of rows.copies) {
          if (row.appliedAt) continue;
          const raw = await client().card(row.copyId), copy = normalizeMaultCopy(raw);
          if (!connection.config.collections.some(c => c.id === copy.collectionId)) fail("Coleccion no habilitada.", 409);
          await stageMaultPage(db, actor, token, { cards: [raw], nextPage: null, nextSince: new Date().toISOString() }, false);
          prepared.push(await prepare((await listMaultCopies(db, actor, { ids: [copy.copyId] })).copies[0], body.conditionConfirmed === true, true));
        }
        return { prepared };
      } finally { await releaseMaultLease(db, actor, token); }
    },
    async sample(input: unknown) {
      const body = sampleInput(input);
      const connection = await getMaultConnection(db, actor);
      if (connection.config.autoImport) fail("Apaga la importacion automatica antes de probar la muestra.", 409);
      if (!connection.baseline_complete) fail("Completa Leer todo Mault antes de probar la muestra.", 409);
      await this.prepareSelection(body);
      return previewMaultSample(db, actor, body.copyIds, body.conditionConfirmed);
    },
    async apply(input: unknown, sampleOnly = false) {
      client();
      const sample = sampleOnly ? sampleInput(input, true) : null;
      const body = sample ? { copyIds: sample.copyIds, conditionConfirmed: sample.conditionConfirmed, confirmHistory: true } : object(input);
      if (Object.keys(body).some(k => !["copyIds", "confirmHistory", "conditionConfirmed"].includes(k)) || !Array.isArray(body.copyIds)
        || (body.confirmHistory !== undefined && typeof body.confirmHistory !== "boolean")
        || (body.conditionConfirmed !== undefined && typeof body.conditionConfirmed !== "boolean")) fail("Solicitud Mault invalida.");
      const ids = body.copyIds as string[], options = { confirmHistory: body.confirmHistory === true, conditionConfirmed: body.conditionConfirmed === true, existingOnly: sampleOnly, expected: sample?.expected };
      const rows = await listMaultCopies(db, actor, { ids });
      if (rows.copies.length !== new Set(ids).size) fail("Una copia Mault no pertenece al negocio.", 404);
      const { token, connection } = await claimMaultLease(db, actor);
      try {
        if (sampleOnly && connection.config.autoImport) fail("Apaga la importacion automatica antes de probar la muestra.", 409);
        for (const row of rows.copies) if (!row.appliedAt) {
          const raw = await client().card(row.copyId), copy = normalizeMaultCopy(raw);
          if (sampleOnly && sample?.expected?.find(e => e.copyId === row.copyId)?.fingerprint !== maultCopyFingerprint(copy)) fail("La identidad cambio desde la vista previa. Vuelve a revisar la muestra.", 409);
          if (!connection.config.collections.some(c => c.id === copy.collectionId)) fail("La copia cambio a una coleccion no habilitada.", 409);
          await stageMaultPage(db, actor, token, { cards: [raw], nextPage: null, nextSince: new Date().toISOString() }, false);
          const fresh = (await listMaultCopies(db, actor, { ids: [row.copyId] })).copies[0];
          await prepare(fresh, options.conditionConfirmed, options.confirmHistory);
        }
        return await applyMaultCopies(db, actor, ids, { ...options, leaseToken: token });
      } finally { invalidate(); await releaseMaultLease(db, actor, token); }
    },
    async verifyImage(input: unknown) {
      const body = object(input);
      if (Object.keys(body).some(k => !["copyId", "imageUrl", "confirmIdentity", "stamp"].includes(k)) || typeof body.copyId !== "string"
        || typeof body.imageUrl !== "string" || body.confirmIdentity !== true) fail("Confirma explicitamente la identidad de la imagen.");
      const row = (await listMaultCopies(db, actor, { ids: [body.copyId] })).copies[0];
      if (!row || row.appliedAt) fail("Copia pendiente no encontrada.", 404);
      if ((body.stamp ?? null) !== row.copy.stamp) fail("La estampa confirmada no coincide con Mault.");
      const imageUrl = await verifyMaultImage(body.imageUrl, row.copy.sourceLanguage, fetcher);
      const { config } = await getMaultConnection(db, actor);
      await inventoryTransaction(db, async tx => {
        await recordMaultResolution(tx, actor, row.copy, { imageUrl, name: row.copy.name, expansion: row.copy.setName || row.copy.setCode,
          verifiedFingerprint: maultCopyFingerprint(row.copy), verifiedBy: "admin" }, maultPolicyReasons(row.copy, config), true, row.resolved);
        await tx.query(`insert into audit_log(id,business_id,actor_user_id,action,entity_type,entity_id,after_data)
          values($1,$2,$3,'mault.verify_image','mault_copy',$4,$5::jsonb)`, [crypto.randomUUID(), actor.businessId, actor.id, row.copyId,
          JSON.stringify({ fingerprint: maultCopyFingerprint(row.copy), stamp: row.copy.stamp, identityConfirmed: true })]);
      });
      return { verified: true };
    },
  };
}
