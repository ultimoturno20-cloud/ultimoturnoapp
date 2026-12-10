import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase, getDefaultOperationalUser, upsertInventoryItem, createSale, completeReservationSale,
  cancelReservationSale, addInventoryStock, createManagedUser, createClaimSession,
  previewAvailableStockReset, backupAvailableStockReset, applyAvailableStockReset, resetInventoryStock,
  getMaultConnection, createReseller, assignResellerStock, assignOrderToReseller, createResellerOrder, createResellerSale } from "./index.js";

async function fixture() {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-available-reset-")) });
  const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
  const item = await upsertInventoryItem(db, { sku: "RESET-QA", name: "Carta QA", expansion: "Set QA", number: "25",
    language: "EN", condition: "NM", finish: "normal", quantityOnHand: 12, quantityReserved: 0, priceArs: 1234.56, priceUsd: 2.34,
    imageUrl: "https://images.example.test/manual.png" }, actor);
  return { db, actor, item };
}

test("available reset preserves packages, prices, snapshots and ownership; new intake survives paying old orders", async () => {
  const { db, actor, item } = await fixture();
  try {
    const sale = await createSale(db, { customerName: "Comprador QA", saleType: "reservation", channel: "claim",
      lines: [{ inventoryItemId: item.id, quantity: 3, unitPriceArs: 900 }] }, actor);
    await db.query(`insert into sale_items(id,business_id,sale_id,inventory_item_id,quantity,unit_price_ars,line_total_ars,price_currency,display_name)
      values($1,$2,$3,null,1,0,0,'FREE','Free QA')`, [crypto.randomUUID(), actor.businessId, sale.id]);
    const owner = await createManagedUser(db, { displayName: "Owner QA", email: "owner-reset@test.local", password: "qa-local-password-123", role: "stock_owner" }, actor);
    const owned = await addInventoryStock(db, { name: "Stock propio QA", expansion: "QA", number: "2", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 8, priceArs: 800, ownerUserId: owner.id }, actor);
    const protectedTables = async () => JSON.stringify(await Promise.all(["sales", "sale_items", "reservations", "current_prices", "card_products", "card_variants"].map(async table => (await db.query(`select * from ${table} order by ${table === "current_prices" ? "inventory_item_id" : "id"}`)).rows)));
    const before = await protectedTables();
    const preview = await previewAvailableStockReset(db, actor);
    assert.equal(preview.blockers.length, 0);
    assert.deepEqual(preview.totals, { items: 1, itemsToChange: 1, unitsOnHand: 12, protectedUnits: 3, unitsToRemove: 9 });
    assert.equal(await protectedTables(), before, "preview cannot expire or repair orders");
    const { backup, backupReceipt } = await backupAvailableStockReset(db, actor, preview);
    assert.equal(await protectedTables(), before);
    assert.equal(backup.recoveryRows[0].quantityOnHandBefore, 12);
    assert.equal(backup.recoveryRows[0].quantityReservedBefore, 3);
    assert.equal(JSON.stringify(backup).includes("Comprador QA"), false);
    const input = { previewId: preview.previewId, snapshotHash: preview.snapshotHash, backupReceipt,
      requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" as const };
    const receipts = await Promise.all([applyAvailableStockReset(db, actor, input), applyAvailableStockReset(db, actor, input)]);
    assert.deepEqual(receipts[0], receipts[1]);
    assert.equal(receipts[0].unitsRemoved, 9);
    assert.equal(await protectedTables(), before, "reset does not update orders, reservations, prices or images");
    assert.equal((await db.query<{ quantity_on_hand: number }>("select quantity_on_hand from inventory_items where id=$1", [owned.id])).rows[0].quantity_on_hand, 8);
    assert.equal((await db.query("select * from inventory_movements where reference_type='available_reset'")).rows.length, 1);
    await assert.rejects(applyAvailableStockReset(db, actor, { ...input, confirmation: "different" as never }), /escribe/);
    await assert.rejects(applyAvailableStockReset(db, actor, { ...input, backupReceipt: "a".repeat(64) }), /otros datos/);
    await db.query("update idempotency_keys set response_payload=jsonb_set(response_payload,'{preview,expiresAt}','\"2000-01-01T00:00:00Z\"') where key=$1", [`available-reset-preview:${preview.previewId}`]);
    assert.deepEqual(await applyAvailableStockReset(db, actor, input), receipts[0], "lost-response retry survives expiry");
    await addInventoryStock(db, { name: "Carta QA", expansion: "Set QA", number: "25", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 5, priceArs: 1234.56 }, actor, { preserveExistingPrice: true });
    await completeReservationSale(db, sale.id, actor);
    const after = (await db.query<{ quantity_on_hand: number; quantity_reserved: number }>("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0];
    assert.deepEqual(after, { quantity_on_hand: 5, quantity_reserved: 0 });
    await assert.rejects(resetInventoryStock(db, actor), /deshabilitado/);
  } finally { await db.close(); }
});

test("stale, wrong actor/business, no backup, expiry and broken reservations fail without mutation", async () => {
  const { db, actor, item } = await fixture();
  try {
    for (const roles of [[], ["stock_owner"], ["observer"], ["reseller"]]) await assert.rejects(previewAvailableStockReset(db, { ...actor, roles }), /administrador/);
    const preview = await previewAvailableStockReset(db, actor);
    const input = { previewId: preview.previewId, snapshotHash: preview.snapshotHash, backupReceipt: "a".repeat(64), requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" as const };
    await assert.rejects(applyAvailableStockReset(db, actor, input), /respaldo no corresponde/);
    await assert.rejects(backupAvailableStockReset(db, { ...actor, id: crypto.randomUUID() }, preview), /esta sesion/);
    await assert.rejects(backupAvailableStockReset(db, { ...actor, businessId: crypto.randomUUID() }, preview), /esta sesion/);
    await db.query("update inventory_items set quantity_on_hand=13 where id=$1", [item.id]);
    await assert.rejects(backupAvailableStockReset(db, actor, preview), /inventario cambio/);
    const current = await previewAvailableStockReset(db, actor);
    await db.query("update idempotency_keys set response_payload=jsonb_set(response_payload,'{preview,expiresAt}','\"2000-01-01T00:00:00Z\"') where key=$1", [`available-reset-preview:${current.previewId}`]);
    await assert.rejects(backupAvailableStockReset(db, actor, current), /vencio/);
    await db.query("update inventory_items set quantity_reserved=2 where id=$1", [item.id]);
    const broken = await previewAvailableStockReset(db, actor);
    assert.ok(broken.blockers.some(b => b.code === "reservation_mismatch"));
    const { backupReceipt } = await backupAvailableStockReset(db, actor, broken);
    await assert.rejects(applyAvailableStockReset(db, actor, { ...input, previewId: broken.previewId, snapshotHash: broken.snapshotHash, backupReceipt }), /bloqueos/);
    assert.equal((await db.query("select * from inventory_movements where reference_type='available_reset'")).rows.length, 0);
    await db.query("update inventory_items set quantity_reserved=0 where id=$1", [item.id]);
    await createClaimSession(db, { name: "Claim abierto QA" }, actor);
    assert.ok((await previewAvailableStockReset(db, actor)).blockers.some(b => b.code === "active_claim"));
  } finally { await db.close(); }
});

test("cancelling an intact package releases its physical cards after resetting only the free units", async () => {
  const { db, actor, item } = await fixture();
  try {
    const sale = await createSale(db, { customerName: "Cancelacion QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 2, unitPriceArs: 900 }] }, actor);
    const p = await previewAvailableStockReset(db, actor);
    const b = await backupAvailableStockReset(db, actor, p);
    await applyAvailableStockReset(db, actor, { previewId: p.previewId, snapshotHash: p.snapshotHash, backupReceipt: b.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" });
    await cancelReservationSale(db, sale.id, actor);
    assert.deepEqual((await db.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 2, quantity_reserved: 0 });
  } finally { await db.close(); }
});

test("Mault and reseller blockers; folder/no-sale conservation; a failed write rolls back the whole reset", async () => {
  const { db, actor, item } = await fixture();
  try {
    await getMaultConnection(db, actor);
    await db.query("update mault_connections set config=jsonb_set(config,'{autoImport}','true') where business_id=$1", [actor.businessId]);
    assert.ok((await previewAvailableStockReset(db, actor)).blockers.some(b => b.code === "automatic_import_enabled"));
    await db.query("update mault_connections set config=jsonb_set(config,'{autoImport}','false'),lease_until=now()+interval '1 hour' where business_id=$1", [actor.businessId]);
    assert.ok((await previewAvailableStockReset(db, actor)).blockers.some(b => b.code === "mault_intake_in_progress"));
    await db.query("update mault_connections set lease_until=null where business_id=$1", [actor.businessId]);
    const reseller = await createReseller(db, { displayName: "Reset reseller QA", email: "reset-reseller@qa.test", password: "reset-reseller-qa-123", commissionPercent: 10 }, actor);
    await assignResellerStock(db, reseller.reseller.userId, item.id, 1, actor);
    assert.ok((await previewAvailableStockReset(db, actor)).blockers.some(b => b.code === "reseller_assignment"));
    const folder = await upsertInventoryItem(db, { sku: "FOLDER-RESET-QA", name: "Carpeta QA", expansion: "QA", number: "F", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 1, quantityReserved: 0, priceArs: 1000, itemKind: "folder", inventoryStatus: "not_for_sale" }, actor);
    await db.query(`insert into inventory_folder_entries(id,business_id,inventory_item_id,entry_key,name,quantity)
      values($1,$2,$3,'qa','Contenido QA',2)`, [crypto.randomUUID(), actor.businessId, folder.id]);
    const content = JSON.stringify((await db.query("select * from inventory_folder_entries")).rows);
    const preview = await previewAvailableStockReset(db, actor, true); assert.equal(preview.blockers.length, 0);
    const b = await backupAvailableStockReset(db, actor, preview);
    const input = { previewId: preview.previewId, snapshotHash: preview.snapshotHash, backupReceipt: b.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" as const };
    await db.exec(`create function reject_reset_qa() returns trigger language plpgsql as $$ begin raise exception 'QA write failure'; end $$;
      create trigger reject_reset_qa before update on inventory_items for each row execute function reject_reset_qa()`);
    await assert.rejects(applyAvailableStockReset(db, actor, input), /QA write failure/);
    assert.equal((await db.query("select * from inventory_movements where reference_type='available_reset'")).rows.length, 0);
    assert.equal((await db.query("select * from audit_log where action='inventory.reset_available'")).rows.length, 0);
    assert.equal((await db.query("select * from idempotency_keys where action='available-reset-apply'")).rows.length, 0);
    assert.equal((await db.query<{ quantity_returned: number }>("select quantity_returned from reseller_stock_assignments where inventory_item_id=$1", [item.id])).rows[0].quantity_returned, 0);
    assert.equal((await db.query("select * from reseller_stock_events where reference_type='available_reset'")).rows.length, 0);
    await db.exec("drop trigger reject_reset_qa on inventory_items; drop function reject_reset_qa()");
    await applyAvailableStockReset(db, actor, input);
    assert.equal(JSON.stringify((await db.query("select * from inventory_folder_entries")).rows), content);
    assert.deepEqual((await db.query("select quantity_on_hand,inventory_status from inventory_items where id=$1", [folder.id])).rows[0], { quantity_on_hand: 0, inventory_status: "not_for_sale" });
    assert.equal((await db.query<{ quantity_returned: number }>("select quantity_returned from reseller_stock_assignments where inventory_item_id=$1", [item.id])).rows[0].quantity_returned, 1);
  } finally { await db.close(); }
});

test("retirement covers all resellers in scope, backs up counters and rejects equal-balance identity changes", async () => {
  const { db, actor, item } = await fixture();
  try {
    const users = [];
    for (const n of [1, 2]) users.push(await createReseller(db, { displayName: `Baja QA ${n}`, email: `baja-${n}@qa.test`, password: "baja-qa-isolated-123", commissionPercent: 20 }, actor));
    await assignResellerStock(db, users[0].reseller.userId, item.id, 3, actor);
    await assignResellerStock(db, users[1].reseller.userId, item.id, 2, actor);
    const owner = await createManagedUser(db, { displayName: "Baja owner QA", email: "baja-owner@qa.test", password: "baja-owner-qa-123", role: "stock_owner" }, actor);
    const owned = await addInventoryStock(db, { name: "Fuera del alcance QA", expansion: "QA", number: "99", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 4, priceArs: 800, ownerUserId: owner.id }, actor);
    await assignResellerStock(db, users[0].reseller.userId, owned.id, 1, actor);
    await createSale(db, { customerName: "Paquete central QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 2, unitPriceArs: 900 }] }, actor);
    const unchanged = async () => JSON.stringify(await Promise.all(["app_users", "reseller_profiles", "sales", "sale_items", "reservations", "current_prices", "reseller_sales", "reseller_settlements"].map(async t => (await db.query(`select * from ${t} order by ${t === "current_prices" ? "inventory_item_id" : t === "reseller_profiles" ? "user_id" : "id"}`)).rows)));
    const before = await unchanged();
    assert.ok((await previewAvailableStockReset(db, actor)).blockers.some(b => b.code === "reseller_assignment"));
    const p = await previewAvailableStockReset(db, actor, true);
    assert.equal(p.blockers.length, 0); assert.deepEqual(p.resellerRetirement, { assignments: 2, resellers: 2, units: 5 });
    const b = await backupAvailableStockReset(db, actor, p);
    assert.equal(b.backup.resellerAssignmentsBefore?.length, 2);
    assert.ok(b.backup.resellerAssignmentsBefore?.every(a => a.quantityReturned === 0 && a.quantitySold === 0));
    await db.query("update reseller_stock_assignments set quantity_assigned=quantity_assigned+1,quantity_returned=quantity_returned+1 where inventory_item_id=$1 and reseller_user_id=$2", [item.id, users[0].reseller.userId]);
    await assert.rejects(backupAvailableStockReset(db, actor, p), /inventario cambio/);
    const fresh = await previewAvailableStockReset(db, actor, true); const backup = await backupAvailableStockReset(db, actor, fresh);
    const input = { previewId: fresh.previewId, snapshotHash: fresh.snapshotHash, backupReceipt: backup.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" as const };
    const r = await applyAvailableStockReset(db, actor, input); assert.equal(r.retiredResellerUnits, 5); assert.equal(r.retiredResellerAssignments, 2);
    assert.deepEqual(await applyAvailableStockReset(db, actor, input), r);
    assert.equal(await unchanged(), before);
    assert.equal((await db.query("select * from reseller_stock_events where reference_type='available_reset'")).rows.length, 2);
    assert.equal((await db.query("select * from reseller_stock_assignments where inventory_item_id=$1 and quantity_assigned>quantity_sold+quantity_returned", [item.id])).rows.length, 0);
    assert.equal((await db.query<{ quantity_returned: number }>("select quantity_returned from reseller_stock_assignments where inventory_item_id=$1", [owned.id])).rows[0].quantity_returned, 0);
  } finally { await db.close(); }
});

test("central assigned orders and pending portal orders block retirement without changing them", async () => {
  const { db, actor, item } = await fixture();
  try {
    const user = await createReseller(db, { displayName: "Pedidos baja QA", email: "pedidos-baja@qa.test", password: "pedidos-baja-qa-123", commissionPercent: 10 }, actor);
    const sale = await createSale(db, { customerName: "Pedido asignado QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 2, unitPriceArs: 900 }] }, actor);
    await assignOrderToReseller(db, sale.id, user.reseller.userId, actor);
    const p = await previewAvailableStockReset(db, actor, true); assert.ok(p.blockers.some(b => b.code === "reseller_pending_order"));
    const b = await backupAvailableStockReset(db, actor, p);
    await assert.rejects(applyAvailableStockReset(db, actor, { previewId: p.previewId, snapshotHash: p.snapshotHash, backupReceipt: b.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" }), /bloqueos/);
    assert.equal((await db.query<{ status: string }>("select status from sales where id=$1", [sale.id])).rows[0].status, "pending");
    await cancelReservationSale(db, sale.id, actor);
    await assignResellerStock(db, user.reseller.userId, item.id, 2, actor);
    await createResellerOrder(db, { customerName: "Portal QA", lines: [{ inventoryItemId: item.id, quantity: 1, unitPriceArs: 900 }] }, { ...actor, id: user.reseller.userId, roles: ["reseller"] });
    const portal = await previewAvailableStockReset(db, actor, true); assert.ok(portal.blockers.some(b => b.code === "reseller_pending_order"));
    assert.equal((await db.query("select * from reseller_stock_events where reference_type='available_reset'")).rows.length, 0);
  } finally { await db.close(); }
});

test("deleting a reseller order releases only its reservations and assignment, leaving the direct buyer unchanged", async () => {
  const { db, actor, item } = await fixture();
  try {
    const reseller = await createReseller(db, { displayName: "Eliminar orden QA", email: "eliminar-orden@qa.test", password: "eliminar-orden-qa-123", commissionPercent: 10 }, actor);
    const make = (customerName: string, quantity: number) => createSale(db, { customerName, saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity, unitPriceArs: 900 }] }, actor);
    const direct = await make("Directo QA", 3); const target = await make("Revendedor QA", 2);
    await assignOrderToReseller(db, target.id, reseller.reseller.userId, actor);
    await db.query("update sales set amount_paid_ars=450 where id=$1", [target.id]);
    const directRows = async () => JSON.stringify(await Promise.all([
      db.query("select * from sales where id=$1", [direct.id]), db.query("select * from sale_items where sale_id=$1 order by id", [direct.id]),
      db.query("select * from reservations where external_cart_id=$1 order by id", [direct.id]), db.query("select * from current_prices order by inventory_item_id")
    ]));
    const before = await directRows();
    const result = await cancelReservationSale(db, target.id, actor); assert.equal(result.status, "cancelled");
    assert.equal(result.amountPaidArs, 450);
    assert.equal(await directRows(), before);
    assert.deepEqual((await db.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 12, quantity_reserved: 3 });
    assert.equal((await db.query<{ quantity_returned: number }>("select quantity_returned from reseller_stock_assignments where inventory_item_id=$1", [item.id])).rows[0].quantity_returned, 2);
    await assert.rejects(cancelReservationSale(db, target.id, actor), /no esta pendiente/);
    assert.equal(await directRows(), before);
  } finally { await db.close(); }
});

test("portal cleanup is explicit, scoped, backed up, atomic and idempotent; direct packages and past sales survive", async () => {
  const { db, actor, item } = await fixture();
  try {
    const reseller = await createReseller(db, { displayName: "Portal cleanup QA", email: "portal-cleanup@qa.test", password: "portal-cleanup-qa-123", commissionPercent: 10 }, actor);
    const portalActor = { ...actor, id: reseller.reseller.userId, roles: ["reseller"] };
    await createSale(db, { customerName: "Direct package QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 3, unitPriceArs: 900 }] }, actor);
    await assignResellerStock(db, reseller.reseller.userId, item.id, 4, actor);
    const past = await createResellerSale(db, { customerName: "Past sale QA", lines: [{ inventoryItemId: item.id, quantity: 1, unitPriceArs: 900 }] }, portalActor);
    await createResellerOrder(db, { customerName: "Pending portal QA", lines: [{ inventoryItemId: item.id, quantity: 2, unitPriceArs: 900 }] }, portalActor);
    const target = (await db.query<{ id: string }>("select id from reseller_orders where status='pending'")).rows[0].id;
    const owner = await createManagedUser(db, { displayName: "Portal owner QA", email: "portal-owner@qa.test", password: "portal-owner-qa-123", role: "stock_owner" }, actor);
    const owned = await addInventoryStock(db, { name: "Owned portal QA", expansion: "QA", number: "99", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 2, priceArs: 1000, ownerUserId: owner.id }, actor);
    await assignResellerStock(db, reseller.reseller.userId, owned.id, 1, actor);
    await createResellerOrder(db, { customerName: "Owned pending QA", lines: [{ inventoryItemId: owned.id, quantity: 1, unitPriceArs: 1000 }] }, portalActor);
    const intact = async () => JSON.stringify(await Promise.all(["sales", "sale_items", "reservations", "current_prices", "reseller_sales", "reseller_sale_items"].map(async t => (await db.query(`select * from ${t} order by ${t === "current_prices" ? "inventory_item_id" : "id"}`)).rows)));
    const before = await intact();
    await assert.rejects(previewAvailableStockReset(db, actor, false, true), /Opcion/);
    for (const roles of [[], ["reseller"], ["stock_owner"]]) await assert.rejects(previewAvailableStockReset(db, { ...actor, roles }, true, true), /administrador/);
    assert.ok((await previewAvailableStockReset(db, actor, true)).blockers.some(b => b.code === "reseller_pending_order"));
    async function prepare() {
      const p = await previewAvailableStockReset(db, actor, true, true); const b = await backupAvailableStockReset(db, actor, p);
      return { p, b, input: { previewId: p.previewId, snapshotHash: p.snapshotHash, backupReceipt: b.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" as const } };
    }
    // Change workflow evidence without updated_at: these fields themselves must
    // invalidate the hash and exclude a pending order from cancellation.
    for (const [column, value, restore] of [["payment_status", "paid", "pending"], ["fulfillment_status", "delivered", "to_pack"],
      ["converted_sale_id", past.id, null], ["paid_at", "2026-01-01T00:00:00Z", null], ["delivered_at", "2026-01-01T00:00:00Z", null], ["cancelled_at", "2026-01-01T00:00:00Z", null]]) {
      const { input } = await prepare();
      await db.query(`update reseller_orders set ${column}=$1 where id=$2`, [value, target]);
      await assert.rejects(applyAvailableStockReset(db, actor, input), /inventario cambio/);
      const blocked = await previewAvailableStockReset(db, actor, true, true);
      assert.equal(blocked.resellerPortalCancellation?.orders, 0);
      assert.ok(blocked.blockers.some(b => b.code === "reseller_pending_order"));
      await db.query(`update reseller_orders set ${column}=$1 where id=$2`, [restore, target]);
    }
    const { p, b, input } = await prepare();
    assert.equal(p.blockers.length, 0);
    assert.deepEqual(p.resellerPortalCancellation, { orders: 1, units: 2, orderIds: [target] });
    assert.equal(b.backup.resellerPortalOrdersBefore?.[0].id, target);
    assert.equal(b.backup.resellerPortalOrdersBefore?.[0].lines[0].quantity, 2);
    assert.ok(!JSON.stringify(b.backup).includes("Pending portal QA"));
    const transaction = db.transaction.bind(db);
    db.transaction = (async (work: Parameters<typeof db.transaction>[0]) => transaction(async tx => {
      const query = tx.query.bind(tx);
      tx.query = (async (sql: string, params?: unknown[]) => { if (sql.includes("insert into inventory_movements")) throw new Error("Portal rollback QA"); return query(sql, params); }) as typeof tx.query;
      return work(tx);
    })) as typeof db.transaction;
    try { await assert.rejects(applyAvailableStockReset(db, actor, input), /Portal rollback QA/); }
    finally { db.transaction = transaction; }
    assert.equal((await db.query<{ status: string }>("select status from reseller_orders where id=$1", [target])).rows[0].status, "pending");
    const receipt = await applyAvailableStockReset(db, actor, input);
    assert.equal(receipt.cancelledResellerPortalOrders, 1);
    assert.deepEqual(await applyAvailableStockReset(db, actor, input), receipt);
    assert.equal(await intact(), before);
    assert.deepEqual((await db.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 3, quantity_reserved: 3 });
    assert.equal((await db.query<{ status: string }>("select status from reseller_orders where id=$1", [target])).rows[0].status, "cancelled");
    assert.equal((await db.query("select * from reseller_orders where status='pending'")).rows.length, 1, "owned-stock portal order is preserved");
    const audit = (await db.query<{ before_data: { resellerPortalOrders: Array<{ id: string }> } }>("select before_data from audit_log where action='inventory.reset_available'")).rows;
    assert.equal(audit.length, 1); assert.equal(audit[0].before_data.resellerPortalOrders[0].id, target);
  } finally { await db.close(); }
});
