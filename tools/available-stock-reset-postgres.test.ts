import assert from "node:assert/strict";
import crypto from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { createOperationalDatabase, getDefaultOperationalUser, addInventoryStock, createSale, cancelReservationSale,
  previewAvailableStockReset, backupAvailableStockReset, applyAvailableStockReset, createReseller, assignResellerStock, createResellerOrder, confirmOwnResellerOrder } from "../packages/db/dist/index.js";

// Deliberately outside the normal test glob. Only the disposable CI service
// supplies this URL; never falls back to DATABASE_URL or operational settings.
test("PostgreSQL preparation allows traffic; reset serializes intake reads and rolls back lock timeouts", { timeout: 30000 }, async () => {
  const raw = process.env.RESET_TEST_POSTGRES_URL;
  assert.ok(raw, "RESET_TEST_POSTGRES_URL must target the disposable CI database");
  const url = new URL(raw);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
  assert.equal(url.pathname, "/reset_qa"); assert.equal(url.username, "reset_qa");
  const connect = async (name: string) => {
    const connection = new URL(url); connection.searchParams.set("application_name", name);
    return createOperationalDatabase({ driver: "postgres", databaseUrl: connection.toString(), poolMax: 1 });
  };
  const reset = await connect("reset-qa-reset");
  const writer = await connect("reset-qa-writer");
  const monitor = await connect("reset-qa-monitor");
  const releases: Array<() => void> = [];
  // Pause a real transaction AFTER SELECT, retaining its relation read locks.
  function pauseNextRead(db: PGlite) {
    let entered!: () => void, release!: () => void;
    const ready = new Promise<void>(r => { entered = r; });
    const resume = new Promise<void>(r => { release = r; }); releases.push(release);
    const original = db.transaction.bind(db);
    db.transaction = (async (work: (tx: PGlite) => Promise<unknown>) => original(async tx => {
      const query = tx.query.bind(tx); let paused = false;
      tx.query = (async (sql: string, params?: unknown[]) => {
        const result = await query(sql, params);
        if (!paused && sql.includes("from inventory_items")) { paused = true; entered(); await resume; }
        return result;
      }) as typeof tx.query;
      return work(tx as unknown as PGlite);
    })) as typeof db.transaction;
    return { ready, release, restore: () => { db.transaction = original; } };
  }
  async function blocked(application: string, mode: string) {
    const until = Date.now() + 1200;
    do {
      const rows = await monitor.query(`select 1 from pg_locks l join pg_stat_activity a on a.pid=l.pid
        where a.application_name=$1 and l.mode=$2 and not l.granted`, [application, mode]);
      if (rows.rows.length) return;
      await delay(10);
    } while (Date.now() < until);
    assert.fail(`Expected blocked ${mode} in ${application}`);
  }
  try {
    const actor = { ...await getDefaultOperationalUser(reset), roles: ["admin"] };
    const card = { name: "Concurrent QA", expansion: "QA", number: "001", language: "EN", condition: "NM", finish: "normal", priceArs: 1200 };
    const item = await addInventoryStock(reset, { ...card, quantityOnHand: 12 }, actor);
    await createSale(reset, { customerName: "Pack QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 3, unitPriceArs: 900 }] }, actor);
    async function input(retire = false, cancelPortal = false) {
      const p = await previewAvailableStockReset(reset, actor, retire, cancelPortal); const b = await backupAvailableStockReset(reset, actor, p);
      return { previewId: p.previewId, snapshotHash: p.snapshotHash, backupReceipt: b.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" as const };
    }
    const first = await input();
    const oldRead = pauseNextRead(writer);
    const oldIntake = addInventoryStock(writer, { ...card, quantityOnHand: 1 }, actor, { preserveExistingPrice: true });
    await oldRead.ready;
    // An ordinary transaction retaining read locks used to make both preparation
    // steps fail with "inventory busy". Neither step needs exclusive locks.
    const concurrentPreview = await previewAvailableStockReset(reset, actor);
    const concurrentBackup = await backupAvailableStockReset(reset, actor, concurrentPreview);
    assert.equal(concurrentPreview.totals.unitsToRemove, 9);
    assert.equal(concurrentBackup.backup.recoveryRows[0].quantityOnHandBefore, 12);
    const attempt = applyAvailableStockReset(reset, actor, first).then(value => ({ value, error: null }), error => ({ value: null, error }));
    await blocked("reset-qa-reset", "AccessExclusiveLock"); oldRead.release();
    await oldIntake; oldRead.restore();
    assert.match(String((await attempt).error?.message), /inventario cambio/);
    assert.equal((await monitor.query<{ quantity_on_hand: number }>("select quantity_on_hand from inventory_items where id=$1", [item.id])).rows[0].quantity_on_hand, 13);

    // A reservation committed between snapshot queries must not mix old stock
    // counters with new order lines. Preparation sees one consistent snapshot;
    // the next step detects that it has since changed.
    const heldPreview = pauseNextRead(reset);
    const preparing = previewAvailableStockReset(reset, actor);
    await heldPreview.ready;
    const concurrentSale = await createSale(writer, { customerName: "Snapshot QA", saleType: "reservation", channel: "claim",
      lines: [{ inventoryItemId: item.id, quantity: 1, unitPriceArs: 900 }] }, actor);
    heldPreview.release();
    const consistentPreview = await preparing; heldPreview.restore();
    assert.equal(consistentPreview.totals.protectedUnits, 3);
    assert.equal(consistentPreview.blockers.length, 0);
    await assert.rejects(backupAvailableStockReset(reset, actor, consistentPreview), /inventario cambio/);
    await cancelReservationSale(writer, concurrentSale.id, actor);

    const second = await input();
    const duringReset = pauseNextRead(reset);
    const resetting = applyAvailableStockReset(reset, actor, second);
    await duringReset.ready;
    const newIntake = addInventoryStock(writer, { ...card, quantityOnHand: 1 }, actor, { preserveExistingPrice: true });
    await blocked("reset-qa-writer", "AccessShareLock"); duringReset.release();
    await resetting; duringReset.restore(); await newIntake;
    assert.deepEqual((await monitor.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 4, quantity_reserved: 3 });
    assert.equal((await applyAvailableStockReset(reset, actor, second)).unitsRemoved, 10);

    const third = await input();
    const held = pauseNextRead(writer);
    const waiting = addInventoryStock(writer, { ...card, quantityOnHand: 1 }, actor, { preserveExistingPrice: true });
    await held.ready;
    await assert.rejects(applyAvailableStockReset(reset, actor, third), /inventario esta ocupado/);
    held.release(); await waiting; held.restore();
    assert.equal((await monitor.query("select * from inventory_movements where reference_type='available_reset'")).rows.length, 1);
    assert.deepEqual((await monitor.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 5, quantity_reserved: 3 });
    const reseller = await createReseller(reset, { displayName: "Concurrent reseller QA", email: "concurrent-reseller@qa.test", password: "concurrent-reseller-qa-123", commissionPercent: 10 }, actor);
    await assignResellerStock(reset, reseller.reseller.userId, item.id, 2, actor);
    const retirement = await input(true);
    const holdReset = pauseNextRead(reset);
    const retiring = applyAvailableStockReset(reset, actor, retirement);
    await holdReset.ready;
    const portalOrder = createResellerOrder(writer, { customerName: "Concurrent portal QA", lines: [{ inventoryItemId: item.id, quantity: 1, unitPriceArs: 1200 }] }, { ...actor, id: reseller.reseller.userId, roles: ["reseller"] })
      .then(value => ({ value, error: null }), error => ({ value: null, error }));
    await blocked("reset-qa-writer", "AccessShareLock"); holdReset.release();
    const retirementReceipt = await retiring; holdReset.restore();
    assert.equal(retirementReceipt.retiredResellerUnits, 2);
    assert.match(String((await portalOrder).error?.message), /pedido supera/);
    assert.equal((await monitor.query("select * from reseller_orders where status='pending'")).rows.length, 0);
    assert.equal((await monitor.query("select * from reseller_stock_events where reference_type='available_reset'")).rows.length, 1);
    assert.deepEqual((await monitor.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 3, quantity_reserved: 3 });

    // Preparation must finish its receipt INSERT even when apply starts after
    // its inventory read. Both paths acquire the receipt-table lock first.
    const simultaneous = await input();
    const heldPreparation = pauseNextRead(reset);
    const concurrentPreparation = previewAvailableStockReset(reset, actor);
    await heldPreparation.ready;
    const concurrentApply = applyAvailableStockReset(writer, actor, simultaneous);
    await blocked("reset-qa-writer", "AccessExclusiveLock");
    heldPreparation.release();
    assert.equal((await concurrentPreparation).totals.protectedUnits, 3);
    heldPreparation.restore();
    assert.equal((await concurrentApply).unitsRemoved, 0);

    await addInventoryStock(reset, { ...card, quantityOnHand: 1 }, actor, { preserveExistingPrice: true });
    await assignResellerStock(reset, reseller.reseller.userId, item.id, 1, actor);
    const portalActor = { ...actor, id: reseller.reseller.userId, roles: ["reseller"] };
    await createResellerOrder(reset, { customerName: "Cancel pending QA", lines: [{ inventoryItemId: item.id, quantity: 1, unitPriceArs: 1200 }] }, portalActor);
    const portalId = (await monitor.query<{ id: string }>("select id from reseller_orders where status='pending'")).rows[0].id;
    const cancelInput = await input(true, true);
    const holdCancellation = pauseNextRead(reset);
    const cancelling = applyAvailableStockReset(reset, actor, cancelInput);
    await holdCancellation.ready;
    const confirming = confirmOwnResellerOrder(writer, portalId, portalActor).then(value => ({ value, error: null }), error => ({ value: null, error }));
    await blocked("reset-qa-writer", "AccessShareLock"); holdCancellation.release();
    assert.equal((await cancelling).cancelledResellerPortalOrders, 1); holdCancellation.restore();
    assert.match(String((await confirming).error?.message), /ya no esta pendiente/);
    assert.equal((await monitor.query("select * from reseller_orders where status='pending'")).rows.length, 0);
    assert.deepEqual((await monitor.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0], { quantity_on_hand: 3, quantity_reserved: 3 });
  } finally { releases.forEach(release => release()); await Promise.allSettled([reset.close(), writer.close(), monitor.close()]); }
});
