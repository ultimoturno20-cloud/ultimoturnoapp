import crypto from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { availableStockResetQuantities, type AvailableStockResetPreview, type AvailableStockResetBackup,
  type AvailableStockResetApplyInput, type AvailableStockResetReceipt, type AvailableStockResetPortalOrder } from "@ultimoturno/domain";
import { inventoryTransaction, type AuthenticatedUser } from "./index.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = (value: unknown) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
function fail(message: string, statusCode = 409): never { throw Object.assign(new Error(message), { statusCode }); }
function admin(actor: AuthenticatedUser) { if (!actor.roles?.includes("admin")) fail("Se requiere administrador.", 403); }
function id(value: unknown) { if (typeof value !== "string" || !uuid.test(value)) fail("Identificador invalido.", 400); }

// Preparation only records receipts. A consistent MVCC snapshot lets normal
// inventory traffic continue; apply revalidates its hash under exclusive locks.
async function preparation<T>(db: PGlite, actor: AuthenticatedUser, work: (tx: PGlite) => Promise<T>) {
  admin(actor);
  return inventoryTransaction(db, async tx => {
    await tx.exec("set transaction isolation level repeatable read");
    // Take the receipt-write lock first, matching apply's lock order. Otherwise
    // apply could hold receipts while waiting for our inventory reads, and our
    // final receipt INSERT would wait for apply. Ordinary receipt writes coexist.
    await tx.exec("lock table idempotency_keys in row exclusive mode");
    return work(tx);
  });
}

// These short, coarse table locks also cover writers that do not use a reset
// lease. ACCESS EXCLUSIVE also blocks ordinary SELECTs: legacy intake computes
// absolute quantities from a read, so merely blocking DML would resurrect units.
// Transactions that already read these tables must finish before we acquire
// these locks; transactions starting later cannot read until after our commit.
// A busy system fails rather than waiting indefinitely. PGlite serializes txs.
async function locked<T>(db: PGlite, actor: AuthenticatedUser, work: (tx: PGlite) => Promise<T>) {
  admin(actor);
  return inventoryTransaction(db, async tx => {
    await tx.exec("set local lock_timeout = '1500ms'");
    await tx.exec(`lock table idempotency_keys, inventory_items, reservations, sales, sale_items,
      claim_sessions, claim_cards, mault_connections, mault_copies, reseller_stock_assignments,
      card_products, card_variants, current_prices, inventory_folder_entries, stock_read_snapshots,
      reseller_orders, reseller_order_items, reseller_stock_events
      in access exclusive mode`);
    return work(tx);
  }).catch(error => {
    if (["55P03", "40P01"].includes(error?.code)) fail("El inventario esta ocupado. Espera y vuelve a intentar.");
    throw error;
  });
}

type Item = { id: string; sku: string; name: string; expansion: string; card_number: string;
  quantity_on_hand: number; quantity_reserved: number; active: boolean; updated_at: string };
type Reservation = { id: string; inventory_item_id: string; external_cart_id: string | null; quantity: number; status: string };
type Line = { id: string; sale_id: string; inventory_item_id: string | null; quantity: number; price_currency: string };
type Sale = { id: string; sale_type: string; status: string; assigned_reseller_user_id: string | null };
type Assignment = { id: string; reseller_user_id: string; inventory_item_id: string; quantity_assigned: number; quantity_sold: number; quantity_returned: number; updated_at: string };

async function snapshot(tx: PGlite, actor: AuthenticatedUser, retire = false, cancelPortal = false) {
  const business = [actor.businessId];
  const items = (await tx.query<Item>(`select ii.*, p.name,p.expansion,p.card_number,
    to_jsonb(p) as product_snapshot,to_jsonb(v) as variant_snapshot,to_jsonb(cp) as price_snapshot
    from inventory_items ii join card_products p on p.id=ii.product_id and p.business_id=ii.business_id
    join card_variants v on v.id=ii.variant_id and v.business_id=ii.business_id
    left join current_prices cp on cp.inventory_item_id=ii.id
    where ii.business_id=$1 and ii.owner_user_id is null order by ii.id`, business)).rows;
  const reservations = (await tx.query<Reservation>("select * from reservations where business_id=$1 order by id", business)).rows;
  const sales = (await tx.query<Sale>(`select id,sale_type,status,assigned_reseller_user_id,total_ars,total_usd,completed_at,cancelled_at
    from sales where business_id=$1 order by id`, business)).rows;
  const lines = (await tx.query<Line>("select * from sale_items where business_id=$1 order by id", business)).rows;
  const claims = (await tx.query<{ id: string; status: string }>("select id,status,updated_at,closed_sale_ids from claim_sessions where business_id=$1 order by id", business)).rows;
  const mault = (await tx.query<{ config: { autoImport?: boolean }; lease_until: string | null }>(
    "select config,version,lease_until from mault_connections where business_id=$1 order by business_id", business)).rows;
  const assigned = (await tx.query<Assignment>("select * from reseller_stock_assignments where business_id=$1 order by id", business)).rows;
  const resellerOrders = (await tx.query<{ id: string; status: string; reseller_user_id: string; payment_status: string; fulfillment_status: string;
    converted_sale_id: string | null; paid_at: string | null; delivered_at: string | null; cancelled_at: string | null; updated_at: string }>(
    `select id,status,reseller_user_id,payment_status,fulfillment_status,converted_sale_id,paid_at,delivered_at,cancelled_at,updated_at
    from reseller_orders where business_id=$1 order by id`, business)).rows;
  const resellerLines = (await tx.query<{ id: string; order_id: string; inventory_item_id: string; quantity: number }>("select * from reseller_order_items where business_id=$1 order by id", business)).rows;
  const resellerEvents = (await tx.query("select id,reseller_user_id,inventory_item_id,event_type,quantity,reference_type,reference_id from reseller_stock_events where business_id=$1 order by id", business)).rows;
  const folders = (await tx.query("select * from inventory_folder_entries where business_id=$1 order by id", business)).rows;
  const blockers: AvailableStockResetPreview["blockers"] = [];
  if (claims.some(c => !["closed", "archived"].includes(c.status))) blockers.push({ code: "active_claim", message: "Hay un claim abierto. Cerralo antes de reiniciar el disponible." });
  if (mault.some(m => m.config.autoImport)) blockers.push({ code: "automatic_import_enabled", message: "Apaga la importacion automatica de Mault antes de preparar el reinicio." });
  if (mault.some(m => m.lease_until && new Date(m.lease_until).getTime() > Date.now())) blockers.push({ code: "mault_intake_in_progress", message: "Mault esta trabajando. Espera a que termine y prepara otra vista previa." });
  const scope = new Set(items.filter(i => i.active).map(i => i.id));
  const pending = new Set(sales.filter(s => s.sale_type === "reservation" && ["pending", "packed"].includes(s.status)).map(s => s.id));
  const retirement = assigned.filter(a => scope.has(a.inventory_item_id) && a.quantity_assigned > a.quantity_sold + a.quantity_returned).map(a => ({
    assignmentId: a.id, resellerUserId: a.reseller_user_id, inventoryItemId: a.inventory_item_id,
    quantityAssigned: Number(a.quantity_assigned), quantitySold: Number(a.quantity_sold), quantityReturned: Number(a.quantity_returned),
    unitsToRetire: Number(a.quantity_assigned) - Number(a.quantity_sold) - Number(a.quantity_returned), updatedAt: String(a.updated_at)
  }));
  const pendingAssigned = new Set(sales.filter(s => pending.has(s.id) && s.assigned_reseller_user_id).map(s => s.id));
  const pendingPortal = new Set(resellerOrders.filter(o => o.status === "pending").map(o => o.id));
  const scopedPortal = new Set(resellerLines.filter(l => scope.has(l.inventory_item_id) && pendingPortal.has(l.order_id)).map(l => l.order_id));
  const portalOrders: AvailableStockResetPortalOrder[] = cancelPortal ? resellerOrders.filter(o => scopedPortal.has(o.id)
    && o.payment_status === "pending" && ["to_pack", "to_deliver"].includes(o.fulfillment_status)
    && !o.converted_sale_id && !o.paid_at && !o.delivered_at && !o.cancelled_at).map(o => ({
      id: o.id, resellerUserId: o.reseller_user_id, status: "pending", updatedAt: String(o.updated_at),
      lines: resellerLines.filter(l => l.order_id === o.id).map(l => ({ id: l.id, inventoryItemId: l.inventory_item_id, quantity: Number(l.quantity) }))
    })) : [];
  const cancellable = new Set(portalOrders.map(o => o.id));
  if (retire && lines.some(l => l.inventory_item_id && scope.has(l.inventory_item_id) && pendingAssigned.has(l.sale_id))) {
    blockers.push({ code: "reseller_pending_order", message: "Hay ordenes centrales pendientes asignadas a revendedores. Cancelalas desde la limpieza de revendedores en Ordenes antes de reiniciar." });
  }
  if ([...scopedPortal].some(orderId => !cancellable.has(orderId))) {
    blockers.push({ code: "reseller_pending_order", message: cancelPortal
      ? "Un pedido pendiente del antiguo portal tiene pago, entrega, conversion o cancelacion registrada. Se conserva y requiere revision antes del reinicio."
      : "Hay pedidos pendientes del antiguo portal. Inclui su cancelacion al dar de baja las asignaciones y prepara otra vista previa." });
  }
  const expected = new Map<string, number>();
  const observed = new Map<string, number>();
  const sum = (map: Map<string, number>, key: string, quantity: number) => map.set(key, (map.get(key) || 0) + Number(quantity));
  for (const line of lines) if (pending.has(line.sale_id) && (line.inventory_item_id === null || scope.has(line.inventory_item_id))) {
    if (!line.inventory_item_id && line.price_currency !== "FREE") blockers.push({ code: "reservation_mismatch", message: "Una orden pendiente contiene cartas sin ficha de inventario. Revisa sus paquetes antes de reiniciar." });
    else if (line.inventory_item_id) sum(expected, `${line.inventory_item_id}/${line.sale_id}`, line.quantity);
  }
  for (const r of reservations) if (r.status === "active" && scope.has(r.inventory_item_id)) {
    sum(observed, `${r.inventory_item_id}/${r.external_cart_id || ""}`, r.quantity);
  }
  const mismatched = new Set<string>();
  for (const key of new Set([...expected.keys(), ...observed.keys()])) {
    if (expected.get(key) !== observed.get(key)) mismatched.add(key.split("/")[0]);
  }
  const rows: AvailableStockResetPreview["rows"] = [];
  for (const item of items.filter(i => i.active)) {
    const protectedUnits = lines.filter(l => l.inventory_item_id === item.id && pending.has(l.sale_id)).reduce((s, l) => s + Number(l.quantity), 0);
    let quantities = { unitsToRemove: 0, quantityOnHandAfter: Number(item.quantity_on_hand) };
    try { quantities = availableStockResetQuantities(Number(item.quantity_on_hand), Number(item.quantity_reserved), protectedUnits); }
    catch { mismatched.add(item.id); }
    if (mismatched.has(item.id)) blockers.push({ code: "reservation_mismatch", inventoryItemId: item.id, message: `${item.sku}: las cantidades y reservas no coinciden con las ordenes. Hace falta conciliarlas.` });
    if (!retire && retirement.some(a => a.inventoryItemId === item.id)) blockers.push({ code: "reseller_assignment", inventoryItemId: item.id, message: `${item.sku}: tiene unidades asignadas a revendedores.` });
    rows.push({ inventoryItemId: item.id, sku: item.sku, name: item.name, expansion: item.expansion, cardNumber: item.card_number,
      quantityOnHand: Number(item.quantity_on_hand), quantityReserved: Number(item.quantity_reserved), protectedUnits, ...quantities });
  }
  const totals = { items: rows.length, itemsToChange: rows.filter(r => r.unitsToRemove > 0).length,
    unitsOnHand: rows.reduce((s, r) => s + r.quantityOnHand, 0), protectedUnits: rows.reduce((s, r) => s + r.protectedUnits, 0),
    unitsToRemove: rows.reduce((s, r) => s + r.unitsToRemove, 0) };
  if (!Object.values(totals).every(Number.isSafeInteger)) fail("Los totales exceden el limite seguro.");
  const resellerRetirement = { assignments: retirement.length, resellers: new Set(retirement.map(a => a.resellerUserId)).size, units: retirement.reduce((sum, a) => sum + a.unitsToRetire, 0) };
  if (!Number.isSafeInteger(resellerRetirement.units)) fail("Los totales de asignaciones exceden el limite seguro.");
  const resellerPortalCancellation = { orders: portalOrders.length, units: portalOrders.reduce((sum, o) => sum + o.lines.reduce((n, l) => n + l.quantity, 0), 0), orderIds: portalOrders.map(o => o.id) };
  if (!Number.isSafeInteger(resellerPortalCancellation.units)) fail("Los totales de pedidos exceden el limite seguro.");
  return { items, rows, blockers, totals, retirement, resellerRetirement, portalOrders, resellerPortalCancellation,
    hash: digest({ items, reservations, sales, lines, claims, mault, assigned, folders, resellerOrders, resellerLines, resellerEvents, retire, cancelPortal }) };
}

type Stored = { actorId: string; preview: AvailableStockResetPreview };
async function stored(tx: PGlite, actor: AuthenticatedUser, key: string, action: string) {
  const row = (await tx.query<{ action: string; request_hash: string; response_payload: unknown }>(
    "select action,request_hash,response_payload from idempotency_keys where business_id=$1 and key=$2", [actor.businessId, key])).rows[0];
  if (row && row.action !== action) fail("El identificador ya se uso para otra operacion.");
  return row;
}
async function save(tx: PGlite, actor: AuthenticatedUser, key: string, action: string, hash: string, payload: unknown) {
  await tx.query(`insert into idempotency_keys(business_id,key,action,request_hash,response_payload)
    values($1,$2,$3,$4,$5::jsonb)`, [actor.businessId, key, action, hash, JSON.stringify(payload)]);
}
async function validatePreview(tx: PGlite, actor: AuthenticatedUser, previewId: string, hash: string) {
  id(previewId);
  const record = await stored(tx, actor, `available-reset-preview:${previewId}`, "available-reset-preview");
  const data = record?.response_payload as Stored | undefined;
  if (!data || data.actorId !== actor.id || data.preview.snapshotHash !== hash) fail("La vista previa no corresponde a esta sesion. Prepara otra.");
  if (Date.parse(data.preview.expiresAt) <= Date.now()) fail("La vista previa vencio. Prepara otra y descarga el respaldo nuevamente.");
  const current = await snapshot(tx, actor, data.preview.retireResellerAssignments === true, data.preview.cancelPendingResellerPortalOrders === true);
  if (current.hash !== hash) fail("El inventario cambio. Prepara otra vista previa y otro respaldo.");
  return { ...current, preview: data.preview };
}

export async function previewAvailableStockReset(db: PGlite, actor: AuthenticatedUser, retireResellerAssignments = false, cancelPendingResellerPortalOrders = false): Promise<AvailableStockResetPreview> {
  if (typeof retireResellerAssignments !== "boolean" || typeof cancelPendingResellerPortalOrders !== "boolean"
    || (cancelPendingResellerPortalOrders && !retireResellerAssignments)) fail("Opcion de asignaciones invalida.", 400);
  return preparation(db, actor, async tx => {
    const state = await snapshot(tx, actor, retireResellerAssignments, cancelPendingResellerPortalOrders);
    const preview: AvailableStockResetPreview = { version: 1, businessId: actor.businessId, scope: "central_active_inventory",
      previewId: crypto.randomUUID(), snapshotHash: state.hash, generatedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60000).toISOString(), rows: state.rows, totals: state.totals, blockers: state.blockers,
      ...(retireResellerAssignments ? { retireResellerAssignments: true, resellerRetirement: state.resellerRetirement } : {}),
      ...(cancelPendingResellerPortalOrders ? { cancelPendingResellerPortalOrders: true, resellerPortalCancellation: state.resellerPortalCancellation } : {}) };
    await save(tx, actor, `available-reset-preview:${preview.previewId}`, "available-reset-preview", state.hash, { actorId: actor.id, preview });
    return preview;
  });
}

export async function backupAvailableStockReset(db: PGlite, actor: AuthenticatedUser, input: { previewId: string; snapshotHash: string }) {
  return preparation(db, actor, async tx => {
    const state = await validatePreview(tx, actor, input.previewId, input.snapshotHash);
    // Only a digest is persisted. A random 256-bit bearer receipt is bound to
    // this actor/business/preview; it is never written to audit or logs.
    const backupReceipt = crypto.randomBytes(32).toString("hex");
    await save(tx, actor, `available-reset-backup:${digest(backupReceipt)}`, "available-reset-backup", state.hash,
      { actorId: actor.id, previewId: input.previewId });
    const backup: AvailableStockResetBackup = { version: 1, preview: state.preview, recoveryRows: state.rows.map(row => ({
      inventoryItemId: row.inventoryItemId, quantityOnHandBefore: row.quantityOnHand, quantityReservedBefore: row.quantityReserved,
      quantityOnHandAfter: row.quantityOnHandAfter, updatedAtBefore: String(state.items.find(i => i.id === row.inventoryItemId)!.updated_at) })) };
    if (state.preview.retireResellerAssignments) backup.resellerAssignmentsBefore = state.retirement;
    if (state.preview.cancelPendingResellerPortalOrders) backup.resellerPortalOrdersBefore = state.portalOrders;
    return { backup, backupReceipt };
  });
}

export async function applyAvailableStockReset(db: PGlite, actor: AuthenticatedUser, input: AvailableStockResetApplyInput): Promise<AvailableStockResetReceipt> {
  admin(actor); id(input.requestId); id(input.previewId);
  if (input.confirmation !== "REINICIAR STOCK DISPONIBLE" || typeof input.backupReceipt !== "string" || !/^[a-f0-9]{64}$/.test(input.backupReceipt)) fail("Descarga el respaldo y escribe REINICIAR STOCK DISPONIBLE.", 400);
  return locked(db, actor, async tx => {
    const key = `available-reset-apply:${input.requestId}`;
    const requestHash = digest({ actorId: actor.id, input });
    const previous = await stored(tx, actor, key, "available-reset-apply");
    if (previous) {
      if (previous.request_hash !== requestHash) fail("La solicitud ya se uso con otros datos.");
      return previous.response_payload as AvailableStockResetReceipt;
    }
    const state = await validatePreview(tx, actor, input.previewId, input.snapshotHash);
    const record = await stored(tx, actor, `available-reset-backup:${digest(input.backupReceipt)}`, "available-reset-backup");
    const backup = record?.response_payload as { actorId: string; previewId: string } | undefined;
    if (!backup || backup.actorId !== actor.id || backup.previewId !== input.previewId || record?.request_hash !== state.hash) fail("El respaldo no corresponde a esta vista previa.");
    if (state.blockers.length) fail("Hay bloqueos pendientes. No se modifico el stock.");
    if (state.preview.cancelPendingResellerPortalOrders) {
      // Portal orders do not reserve physical inventory until conversion. Only
      // their status changes; existing central orders/reservations stay intact.
      await tx.query(`update reseller_orders set status='cancelled',cancelled_at=clock_timestamp(),updated_at=clock_timestamp()
        where business_id=$1 and id=any($2::uuid[]) and status='pending'`, [actor.businessId, state.portalOrders.map(o => o.id)]);
    }
    if (state.preview.retireResellerAssignments) {
      await tx.query(`update reseller_stock_assignments a set quantity_returned=a.quantity_returned+r.units,updated_at=clock_timestamp()
        from jsonb_to_recordset($2::jsonb) as r(id uuid,units integer)
        where a.business_id=$1 and a.id=r.id`, [actor.businessId, JSON.stringify(state.retirement.map(a => ({ id: a.assignmentId, units: a.unitsToRetire })))]);
      await tx.query(`insert into reseller_stock_events(id,business_id,reseller_user_id,inventory_item_id,event_type,quantity,reference_type,reference_id,note,created_by)
        select r.id,$1,r.reseller,r.item,'return',r.units,'available_reset',$2,'Baja de asignaciones al reiniciar stock disponible',$3
        from jsonb_to_recordset($4::jsonb) as r(id uuid,reseller uuid,item uuid,units integer)`, [actor.businessId, input.requestId, actor.id,
        JSON.stringify(state.retirement.map(a => ({ id: crypto.randomUUID(), reseller: a.resellerUserId, item: a.inventoryItemId, units: a.unitsToRetire })))]);
    }
    const changes = state.rows.filter(r => r.unitsToRemove > 0).map(r => ({ id: crypto.randomUUID(), item: r.inventoryItemId, delta: -r.unitsToRemove }));
    await tx.query(`insert into inventory_movements(id,business_id,inventory_item_id,movement_type,quantity_delta,
      reference_type,reference_id,idempotency_key,note,created_by)
      select r.id,$1,r.item,'manual_adjustment',r.delta,'available_reset',$2,
        'available-reset:'||$2||':'||r.item::text,'Reinicio del disponible; reservas conservadas',$3
      from jsonb_to_recordset($4::jsonb) as r(id uuid,item uuid,delta integer)`,
      [actor.businessId, input.requestId, actor.id, JSON.stringify(changes)]);
    await tx.query(`update inventory_items set quantity_on_hand=quantity_reserved,updated_at=clock_timestamp()
      where business_id=$1 and owner_user_id is null and active=true and quantity_on_hand>quantity_reserved`, [actor.businessId]);
    const receipt: AvailableStockResetReceipt = { requestId: input.requestId, previewId: input.previewId, snapshotHash: input.snapshotHash,
      appliedAt: new Date().toISOString(), itemsChanged: state.totals.itemsToChange, unitsRemoved: state.totals.unitsToRemove, protectedUnits: state.totals.protectedUnits,
      ...(state.preview.retireResellerAssignments ? { retiredResellerAssignments: state.resellerRetirement.assignments, retiredResellerUnits: state.resellerRetirement.units } : {}),
      ...(state.preview.cancelPendingResellerPortalOrders ? { cancelledResellerPortalOrders: state.portalOrders.length } : {}) };
    await tx.query(`insert into audit_log(id,business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
      values($1,$2,$3,'inventory.reset_available','inventory',$4,$5::jsonb,$6::jsonb)`, [crypto.randomUUID(), actor.businessId,
      actor.id, input.requestId, JSON.stringify(state.preview.retireResellerAssignments ? { inventory: state.rows, resellerAssignments: state.retirement,
        ...(state.preview.cancelPendingResellerPortalOrders ? { resellerPortalOrders: state.portalOrders } : {}) } : state.rows), JSON.stringify(receipt)]);
    await tx.query("update stock_read_snapshots set refreshed_at='1970-01-01'::timestamptz,refresh_started_at=null where business_id=$1", [actor.businessId]);
    await save(tx, actor, key, "available-reset-apply", requestHash, receipt);
    return receipt;
  });
}
