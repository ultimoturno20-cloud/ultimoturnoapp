import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase, getDefaultOperationalUser, addInventoryStock, createSale, createIsolatedStockUser,
  getMaultConnection, applyMaultCopies, recordMaultResolution, claimMaultLease, releaseMaultLease } from "@ultimoturno/db";
import { maultCopyFingerprint } from "@ultimoturno/domain";
import { maultService } from "./mault-integration.js";
import { maultFixtureConfig, maultFixtureCopy, maultFixtureProvider } from "./mault-test-fixtures.js";

test("full Mault reading removes deleted copies from list, totals and queue without touching stock, prices, history or other businesses", async t => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-mault-reconcile-")) });
  t.after(() => db.close());
  const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] }, provider = maultFixtureProvider();
  const cardRequests: URL[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    const parsed = new URL(String(url)); if (parsed.pathname === "/api/v1/cards") cardRequests.push(parsed);
    return provider.fetcher(url, options);
  };
  const source = { baseUrl: "https://mault.test/api", apiKey: "mv_fixture_only" };
  const service = maultService(db, actor, source, { fetcher });
  const config = { ...maultFixtureConfig(), autoImport: false, newItemPriceArs: null };
  await service.configure({ version: 1, config });
  const item = await addInventoryStock(db, { name: "QA Mault es", expansion: "QA Expansion", number: "001", language: "ES", condition: "NM", finish: "normal", location: "Caja QA", quantityOnHand: 5, priceArs: 1250.5 }, actor);
  await createSale(db, { customerName: "Direct package QA", saleType: "reservation", channel: "claim", lines: [{ inventoryItemId: item.id, quantity: 2, unitPriceArs: 1000 }] }, actor);
  const a = maultFixtureCopy("old-a"), b = maultFixtureCopy("imported-b");
  provider.copies.set(a.id, a); provider.copies.set(b.id, b);
  await service.run(true);
  const sample = await service.sample({ copyIds: [b.id], conditionConfirmed: true });
  const expected = sample.lines.map(line => ({ copyId: line.copy.copyId, fingerprint: maultCopyFingerprint(line.copy.copy), inventoryItemId: line.inventoryItemId! }));
  assert.equal((await service.apply({ copyIds: [b.id], conditionConfirmed: true, confirmNotCounted: true, expected }, true)).imported, 1);
  const recorded = (await service.preview({})).copies.find(c => c.copyId === b.id)!;
  const foreign = await createIsolatedStockUser(db, { businessName: "Foreign Mault QA", displayName: "Foreign QA", email: "foreign-reconcile@qa.test", password: "qa-only-password-123", requestId: crypto.randomUUID() }, actor);
  const other = maultService(db, { ...actor, businessId: foreign.business.id }, source, { fetcher });
  await other.configure({ version: 1, config }); await other.run(true);
  const protectedState = async () => JSON.stringify(await Promise.all(["inventory_items", "current_prices", "sales", "sale_items", "reservations", "inventory_movements", "audit_log"].map(async table =>
    (await db.query(`select * from ${table} where business_id=$1 order by ${table === "current_prices" ? "inventory_item_id" : "id"}`, [actor.businessId])).rows)));
  const before = await protectedState();
  provider.copies.clear();
  assert.deepEqual(await service.run(true), { staged: 0, more: false, imported: 0 });
  assert.deepEqual((await service.preview({})).copies, []);
  assert.deepEqual((await service.status()).totals, {});
  assert.equal((await other.preview({})).copies.length, 2);
  assert.equal(await protectedState(), before);
  assert.deepEqual((await getMaultConnection(db, actor)).config, config);
  assert.equal((await db.query("select * from mault_copies where business_id=$1", [actor.businessId])).rows.length, 2);
  // A verifier that fetched an old row before reconciliation cannot resurrect it.
  await assert.rejects(recordMaultResolution(db, actor, recorded.copy, recorded.resolved, [], true, recorded.resolved), /cambio/);
  assert.deepEqual((await applyMaultCopies(db, actor, [b.id], { confirmHistory: true, conditionConfirmed: true, existingOnly: true, expected })).repeated, 1);
  assert.equal(await protectedState(), before);
  // Same imported ID/payload reappears: preserve its receipt and manual image.
  provider.copies.set(b.id, b); await service.run(true);
  const returned = (await service.preview({})).copies[0];
  assert.equal(returned.appliedAt, recorded.appliedAt); assert.deepEqual(returned.resolved, recorded.resolved);
  assert.equal(returned.inventoryItemId, recorded.inventoryItemId);
  for (let i = 1; i <= 3; i++) provider.copies.set(`new-${i}`, maultFixtureCopy(`new-${i}`));
  assert.equal((await service.run(true)).imported, 0);
  assert.equal((await service.preview({})).copies.filter(c => c.status === "pending").length, 3);
  assert.equal(await protectedState(), before);
  assert.ok(cardRequests.every(url => !url.searchParams.has("since")), "manual full reads must not reuse incremental watermarks");
});

test("Mault hides missing copies only after all pages succeed; failure, busy lease and cyclic pages preserve previous list", async t => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-mault-reconcile-pages-")) });
  t.after(() => db.close());
  const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] }, provider = maultFixtureProvider();
  for (const id of ["a", "b", "deleted"]) provider.copies.set(id, maultFixtureCopy(id));
  let paged = false, failure = "503", crossExpiry = false, wallClock = Date.now();
  t.mock.method(Date, "now", () => wallClock);
  const next = "https://mault.test/api/v1/cards?limit=200&cursor=b";
  const fetcher: typeof fetch = async (target, options) => {
    const url = new URL(String(target));
    if (paged && url.pathname === "/api/v1/cards") {
      assert.equal(url.searchParams.has("since"), false);
      const second = url.searchParams.has("cursor");
      if (second && failure === "503") return new Response("", { status: 503 });
      if (second && crossExpiry) wallClock += 1000;
      return new Response(JSON.stringify({ object: "list", data: [provider.copies.get(second ? "b" : "a")], has_more: !second || failure === "cycle",
        next_page: second && !failure ? null : next, next_since: "2026-11-21T00:00:00Z" }), { headers: { "content-type": "application/json" } });
    }
    return provider.fetcher(target, options);
  };
  const service = maultService(db, actor, { baseUrl: "https://mault.test/api", apiKey: "mv_fixture_only" }, { fetcher });
  await service.configure({ version: 1, config: maultFixtureConfig() });
  await service.run(true); paged = true;
  assert.equal((await service.run(true)).more, true);
  const cursor = (await getMaultConnection(db, actor)).next_page;
  await assert.rejects(service.run(true), /503/);
  assert.equal((await service.preview({})).copies.length, 3);
  assert.equal((await getMaultConnection(db, actor)).next_page, cursor);
  const held = await claimMaultLease(db, actor);
  await assert.rejects(service.run(true), /sincronizando/); await releaseMaultLease(db, actor, held.token);
  failure = "cycle"; await assert.rejects(service.run(true), /Paginacion/);
  assert.equal((await service.preview({})).copies.length, 3);
  failure = "";
  const boundaryPrefix = "mault-full-read-v1:";
  const boundary = JSON.parse(cursor!.slice(boundaryPrefix.length));
  boundary.savedAt = new Date(wallClock - 299500).toISOString();
  await db.query("update mault_connections set next_page=$2 where business_id=$1", [actor.businessId, boundaryPrefix + JSON.stringify(boundary)]);
  crossExpiry = true;
  // Even a worker advancing a manual checkpoint must only read, with autoImport=true.
  assert.deepEqual(await service.run(), { staged: 1, more: false, imported: 0 });
  crossExpiry = false;
  assert.deepEqual((await service.preview({})).copies.map(c => c.copyId).sort(), ["a", "b"]);
  assert.equal((await service.status()).morePages, false);
  assert.equal((await db.query("select * from inventory_movements")).rows.length, 0);
  assert.equal((await getMaultConnection(db, actor)).config.autoImport, true);
  // A long pause starts a fresh pass, instead of trusting IDs observed before
  // the pause (the source may have been cleared in the meantime).
  await service.run(true);
  const prefix = "mault-full-read-v1:";
  const paused = JSON.parse((await getMaultConnection(db, actor)).next_page!.slice(prefix.length));
  paused.savedAt = "2000-01-01T00:00:00Z";
  await db.query("update mault_connections set next_page=$2 where business_id=$1", [actor.businessId, prefix + JSON.stringify(paused)]);
  paged = false; provider.copies.clear();
  assert.deepEqual(await service.run(), { staged: 0, more: false, imported: 0 });
  assert.deepEqual((await service.preview({})).copies, []);
});

test("an image verification finishing after a full empty reading cannot restore a deleted Mault copy", async t => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-mault-reconcile-image-")) });
  t.after(() => db.close());
  const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] }, provider = maultFixtureProvider();
  provider.copies.set("image-race", maultFixtureCopy("image-race"));
  let release!: () => void, entered!: () => void;
  const ready = new Promise<void>(resolve => { entered = resolve; });
  const resume = new Promise<void>(resolve => { release = resolve; }); t.after(() => release());
  const fetcher: typeof fetch = async (target, options) => {
    if (new URL(String(target)).hostname === "assets.tcgdex.net") { entered(); await resume; }
    return provider.fetcher(target, options);
  };
  const service = maultService(db, actor, { baseUrl: "https://mault.test/api", apiKey: "mv_fixture_only" }, { fetcher });
  await service.configure({ version: 1, config: { ...maultFixtureConfig(), autoImport: false } }); await service.run(true);
  const verification = service.verifyImage({ copyId: "image-race", imageUrl: "https://assets.tcgdex.net/es/qa/image-race/high.png", confirmIdentity: true })
    .then(() => null, error => error);
  await ready; provider.copies.clear(); await service.run(true); release();
  assert.match(String((await verification)?.message), /cambio/);
  assert.deepEqual((await service.preview({})).copies, []);
  assert.equal((await db.query("select * from audit_log where action='mault.verify_image'")).rows.length, 0);
});
