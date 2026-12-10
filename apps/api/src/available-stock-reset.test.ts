import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createServer } from "node:http";
import { createOperationalDatabase, getDefaultOperationalUser, createManagedUser, addInventoryStock, createSale, createReseller, assignResellerStock } from "@ultimoturno/db";
import type { AvailableStockResetPreview, AvailableStockResetBackup } from "@ultimoturno/domain";

test("reset HTTP requires a real admin, backup and fresh preview; keeps package prices and rejects legacy", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "ut-reset-http-"));
  for (const key of Object.keys(process.env)) if (/DATABASE|POSTGRES|SUPABASE|TOKEN|ACCESS_KEY|MAULT/.test(key)) delete process.env[key];
  Object.assign(process.env, { ULTIMOTURNO_ENV: "staging", ULTIMOTURNO_DB_DRIVER: "pglite", PGLITE_DATA_DIR: dir,
    ULTIMOTURNO_ALLOW_EXAMPLES: "false", PRICECHARTING_AUTO_REFRESH_ENABLED: "false", TCGPLAYER_PRICE_AUTO_REFRESH_ENABLED: "false",
    ULTIMOTURNO_ACCESS_KEY: "reset-isolated-only", ULTIMOTURNO_BLUE_RATE_MODE: "manual", ULTIMOTURNO_BLUE_RATE_ARS: "1540" });
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: dir });
  try {
    const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
    for (const role of ["admin", "stock_owner"] as const) await createManagedUser(db, {
      displayName: `Reset HTTP QA ${role}`, email: `reset-${role}@qa.test`, password: "reset-http-isolated-123", role }, actor);
    const item = await addInventoryStock(db, { name: "HTTP carta QA", expansion: "QA", number: "10", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 8, priceArs: 1100.25 }, actor);
    await createSale(db, { customerName: "HTTP paquete QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 2, unitPriceArs: 900 }] }, actor);
    const reseller = await createReseller(db, { displayName: "Baja HTTP QA", email: "baja-http@qa.test", password: "baja-http-qa-123", commissionPercent: 10 }, actor);
    await assignResellerStock(db, reseller.reseller.userId, item.id, 3, actor);
    await db.query(`insert into reseller_orders(id,business_id,reseller_user_id,customer_name) values($1,$2,$3,'Portal HTTP QA')`, [crypto.randomUUID(), actor.businessId, reseller.reseller.userId]);
    await db.query(`insert into reseller_order_items(id,business_id,order_id,inventory_item_id,quantity,unit_price_ars,line_total_ars)
      select $1,business_id,id,$2,1,900,900 from reseller_orders where customer_name='Portal HTTP QA'`, [crypto.randomUUID(), item.id]);
  } finally { await db.close(); }
  const { handleRequest } = await import("./server.js");
  const server = createServer((req, res) => { void handleRequest(req, res); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address(); assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const login = async (role: string) => {
    const response = await fetch(origin + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `reset-${role}@qa.test`, password: "reset-http-isolated-123" }) });
    assert.equal(response.status, 200); return (await response.json() as { token: string }).token;
  };
  const token = await login("admin"); const owner = await login("stock_owner");
  const post = (action: string, body: unknown = {}, bearer = token) => fetch(origin + "/inventory/available-reset/" + action, { method: "POST", headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
  assert.equal((await post("preview", {}, "")).status, 401);
  assert.equal((await post("preview", {}, owner)).status, 403);
  assert.equal((await fetch(origin + "/inventory/available-reset/preview", { method: "POST", headers: { "X-Access-Key": "reset-isolated-only" } })).status, 401);
  for (const body of [null, [], { businessId: crypto.randomUUID() }, { ownerUserId: crypto.randomUUID() }, { retireResellerAssignments: "true" }]) assert.equal((await post("preview", body)).status, 400);
  assert.equal((await fetch(origin + "/inventory/available-reset/preview", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{" })).status, 400);
  const ordinary = await (await post("preview")).json() as AvailableStockResetPreview;
  assert.ok(ordinary.blockers.some(b => b.code === "reseller_assignment"));
  assert.equal((await post("preview", { cancelPendingResellerPortalOrders: "true" })).status, 400);
  assert.equal((await post("preview", { cancelPendingResellerPortalOrders: true })).status, 400);
  const previewResponse = await post("preview", { retireResellerAssignments: true, cancelPendingResellerPortalOrders: true }); assert.equal(previewResponse.status, 200);
  assert.match(previewResponse.headers.get("cache-control") || "", /no-store/);
  const p = await previewResponse.json() as AvailableStockResetPreview;
  assert.equal(p.blockers.length, 0); assert.equal(p.totals.protectedUnits, 2); assert.equal(p.totals.unitsToRemove, 6);
  assert.equal(p.resellerRetirement?.units, 3);
  const backupResponse = await post("backup", { previewId: p.previewId, snapshotHash: p.snapshotHash });
  assert.equal(backupResponse.status, 200);
  const b = await backupResponse.json() as { backup: AvailableStockResetBackup; backupReceipt: string };
  assert.equal(JSON.stringify(b.backup).includes("HTTP paquete QA"), false);
  assert.equal(b.backup.resellerAssignmentsBefore?.[0].unitsToRetire, 3);
  const input = { previewId: p.previewId, snapshotHash: p.snapshotHash, backupReceipt: b.backupReceipt, requestId: crypto.randomUUID(), confirmation: "REINICIAR STOCK DISPONIBLE" };
  assert.equal((await post("apply", { ...input, backupReceipt: "f".repeat(64) })).status, 409);
  assert.equal((await post("apply", { ...input, confirmation: "RESET INVENTARIO" })).status, 400);
  assert.equal((await post("apply", { ...input, retireResellerAssignments: true })).status, 400);
  const applied = await post("apply", input); assert.equal(applied.status, 200);
  const receipt = await applied.json(); assert.equal(receipt.cancelledResellerPortalOrders, 1); assert.deepEqual(await (await post("apply", input)).json(), receipt);
  assert.equal((await post("apply", { ...input, requestId: crypto.randomUUID() })).status, 409);
  const legacy = await fetch(origin + "/inventory/reset-stock", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ confirmation: "RESET INVENTARIO" }) });
  assert.equal(legacy.status, 410);
  const after = await (await post("preview")).json() as AvailableStockResetPreview;
  assert.equal(after.totals.unitsOnHand, 2); assert.equal(after.totals.protectedUnits, 2); assert.equal(after.totals.unitsToRemove, 0);
});
