import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { createOperationalDatabase, getDefaultOperationalUser, createManagedUser, createReseller, addInventoryStock,
  createSale, assignOrderToReseller } from "@ultimoturno/db";
import type { AvailableStockResetPreview } from "@ultimoturno/domain";

test("withdrawn reseller routes reject every role without mutations, while general order cleanup and reset remain", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "ut-sector-retired-"));
  for (const key of Object.keys(process.env)) if (/DATABASE|POSTGRES|SUPABASE|TOKEN|ACCESS_KEY|MAULT/.test(key)) delete process.env[key];
  Object.assign(process.env, { ULTIMOTURNO_ENV: "staging", ULTIMOTURNO_DB_DRIVER: "pglite", PGLITE_DATA_DIR: dir,
    ULTIMOTURNO_ALLOW_EXAMPLES: "false", PRICECHARTING_AUTO_REFRESH_ENABLED: "false", TCGPLAYER_PRICE_AUTO_REFRESH_ENABLED: "false",
    ULTIMOTURNO_ACCESS_KEY: "retired-sector-isolated", ULTIMOTURNO_BLUE_RATE_MODE: "manual", ULTIMOTURNO_BLUE_RATE_ARS: "1540" });
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: dir });
  let targetId = "", directId = "", resellerId = "";
  try {
    const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
    for (const role of ["admin", "stock_owner"] as const) await createManagedUser(db, { displayName: `Retired QA ${role}`, email: `${role}@retired.qa.test`, password: "retired-sector-qa-123", role }, actor);
    resellerId = (await createReseller(db, { displayName: "Retired reseller QA", email: "reseller@retired.qa.test", password: "retired-sector-qa-123", commissionPercent: 10 }, actor)).reseller.userId;
    const item = await addInventoryStock(db, { name: "Retired sector card QA", expansion: "QA", number: "001", language: "EN", condition: "NM", finish: "normal", quantityOnHand: 12, priceArs: 1200 }, actor);
    const make = (customerName: string, quantity: number) => createSale(db, { customerName, saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity, unitPriceArs: 900 }] }, actor);
    targetId = (await make("Reseller buyer QA", 2)).id; directId = (await make("Direct buyer QA", 3)).id;
    await assignOrderToReseller(db, targetId, resellerId, actor);
  } finally { await db.close(); }
  const { handleRequest } = await import("./server.js");
  const server = createServer((req, res) => { void handleRequest(req, res); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address(); assert.ok(address && typeof address !== "string"); const origin = `http://127.0.0.1:${address.port}`;
  const login = async (role: string) => {
    const response = await fetch(origin + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `${role}@retired.qa.test`, password: "retired-sector-qa-123" }) });
    assert.equal(response.status, 200); return (await response.json() as { token: string }).token;
  };
  const admin = await login("admin"); const owner = await login("stock_owner"); const reseller = await login("reseller");
  const call = (route: string, token = admin, method = "GET", body?: unknown) => fetch(origin + route, { method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const read = async (route: string) => { const response = await call(route); assert.equal(response.status, 200); return response.json(); };
  const beforeStock = await read("/stock"); const beforeSales = await read("/sales"); const beforeUsers = await read("/users");
  for (const token of ["", admin, owner, reseller]) {
    for (const route of ["/resellers", `/resellers/${resellerId}`, "/reseller/auth/me", "/reseller/portal", "/reseller/portal/orders", "/dispatch?path=%2Fresellers"]) {
      const response = await call(route, token); assert.equal(response.status, 410, route);
      assert.match((await response.json() as { error: string }).error, /retirado temporalmente/);
    }
    for (const route of ["/reseller/auth/login", "/reseller/portal/orders", `/resellers/${resellerId}/assignments`, `/resellers/${resellerId}/returns`, `/sales/${directId}/assign-reseller`])
      assert.equal((await call(route, token, "POST", { resellerUserId: resellerId, quantity: 1 })).status, 410, route);
  }
  assert.deepEqual(await read("/stock"), beforeStock); assert.deepEqual(await read("/sales"), beforeSales); assert.deepEqual(await read("/users"), beforeUsers);
  assert.deepEqual((await read("/inventory/view")).resellers, []);
  assert.equal((await call(`/sales/${targetId}/cancel`, admin, "POST")).status, 200);
  const remaining = await read("/sales");
  assert.equal(remaining.sales.find((s: { id: string }) => s.id === directId).status, "pending");
  assert.equal(remaining.sales.find((s: { id: string }) => s.id === targetId).status, "cancelled");
  const preview = await call("/inventory/available-reset/preview", admin, "POST", { retireResellerAssignments: true });
  assert.equal(preview.status, 200); const p = await preview.json() as AvailableStockResetPreview;
  assert.equal(p.blockers.length, 0); assert.equal(p.totals.protectedUnits, 3); assert.equal(p.totals.unitsOnHand, 12);
});
