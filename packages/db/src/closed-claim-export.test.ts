import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase, getDefaultOperationalUser, replacePriceChartingCache, createClaimSession,
  addPriceChartingCardsToClaim, updateClaimCard, addClaimFree, closeActiveClaim, getClosedClaimExport, listClaimsWorkspace, previewActiveClaimOrders } from "./index.js";

test("closed exports preserve partial units, prices, frees and scopes without touching an active successor or inventory", async () => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-closed-export-")) });
  try {
    const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
    await replacePriceChartingCache(db, { category: "pokemon-cards", sourceHash: "exports-qa", rowsReceived: 5, rowsSkipped: 0,
      rows: ["partial", "available", "sold", "ignored", "usd"].map((id, index) => ({ priceChartingId: id,
        canonicalUrl: "", sourceUrl: "", productName: "Export QA " + id, normalizedName: id, expansionName: "QA",
        normalizedExpansion: "qa", cardNumber: String(index + 1), loosePriceUsd: 1, imageUrl: "", searchKey: id })) });
    const claimId = (await createClaimSession(db, { name: "Closed export QA" }, actor)).activeClaim!.id;
    const initial = await addPriceChartingCardsToClaim(db, ["partial", "available", "sold", "ignored", "usd"], actor);
    const find = (id: string) => initial.cards.find(card => card.priceChartingId === id)!.id;
    await updateClaimCard(db, find("partial"), { quantity: 3, buyer: "Ana,,Beto", finalPriceArs: 1234.56 }, actor);
    await updateClaimCard(db, find("available"), { quantity: 4, buyer: "", finalPriceArs: 900 }, actor);
    await updateClaimCard(db, find("sold"), { quantity: 2, buyer: "Ana", finalPriceArs: 2000 }, actor);
    await updateClaimCard(db, find("ignored"), { quantity: 5, buyer: "", status: "ignored" }, actor);
    await updateClaimCard(db, find("usd"), { quantity: 2, buyer: "Ana,", finalPriceArs: 0, finalPriceUsd: 2.34 }, actor);
    await addClaimFree(db, { buyer: "Only Free", finalName: "Premio", quantity: 1 }, actor);
    await assert.rejects(getClosedClaimExport(db, claimId, actor), /claim cerrado/);
    const preview = await previewActiveClaimOrders(db, actor);
    const partial = preview.buyers.flatMap(buyer => buyer.lines).find(line => line.claimCardId === find("partial"))!;
    assert.equal(partial.expansionName, "QA"); assert.equal(partial.cardNumber, "1");
    await closeActiveClaim(db, actor, claimId);
    const successor = await createClaimSession(db, { name: "Untouched active claim" }, actor);
    const snapshot = async () => ({ workspace: await listClaimsWorkspace(db, actor.businessId),
      stock: (await db.query("select * from inventory_items order by id")).rows,
      reservations: (await db.query("select * from reservations order by id")).rows,
      sales: (await db.query("select * from sales order by id")).rows,
      audit: (await db.query("select id from audit_log order by id")).rows });
    // Post-close edits must not rewrite the advertised closure snapshot.
    await db.query("update claim_cards set buyer='', quantity=9, final_price_ars=99999, expansion_name='Changed', card_number='999' where id=$1", [find("partial")]);
    await db.query("update sale_items set quantity=99, unit_price_ars=999, line_total_ars=98901 where price_currency <> 'FREE'");
    const before = await snapshot();
    const exported = await getClosedClaimExport(db, claimId, actor);
    assert.equal(exported.claim.id, claimId);
    assert.ok(exported.claim.closedAt);
    assert.deepEqual(exported.leftovers.map(card => [card.productName, card.quantity]), [["Export QA partial", 1], ["Export QA available", 4], ["Export QA usd", 1]]);
    assert.equal(exported.leftovers[0].finalPriceArs, 1234.56);
    assert.equal(exported.leftovers[2].finalPriceUsd, 2.34);
    const ana = exported.buyers.find(buyer => buyer.buyer === "Ana")!;
    assert.ok(ana.lines.some(line => line.name === "Export QA partial - QA - #1"));
    assert.equal(ana.units, 4); assert.equal(ana.totalArs, 5234.56); assert.equal(ana.totalUsd, 2.34);
    const free = exported.buyers.find(buyer => buyer.buyer === "Only Free")!;
    assert.equal(free.units, 1); assert.equal(free.lines[0].free, true); assert.equal(free.totalArs, 0);
    await assert.rejects(getClosedClaimExport(db, claimId, { ...actor, businessId: crypto.randomUUID() }), /claim cerrado/);
    await assert.rejects(getClosedClaimExport(db, claimId, { ...actor, roles: ["stock_owner"] }), /administrador/);
    await assert.rejects(getClosedClaimExport(db, "invalid", actor), /no es valido/);
    await closeActiveClaim(db, actor, claimId); // Existing idempotent recovery must keep successor open.
    assert.deepEqual(await getClosedClaimExport(db, claimId, actor), exported);
    assert.deepEqual(await snapshot(), before);
    assert.equal((await listClaimsWorkspace(db, actor.businessId)).activeClaim?.id, successor.activeClaim!.id);
  } finally { await db.close(); }
});

test("free-only closed claim exports no leftovers and preserves the recipient", async () => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-empty-export-")) });
  try {
    const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
    const id = (await createClaimSession(db, { name: "Empty" }, actor)).activeClaim!.id;
    await addClaimFree(db, { buyer: "Free QA", finalName: "Premio", quantity: 1 }, actor);
    await closeActiveClaim(db, actor, id);
    const data = await getClosedClaimExport(db, id, actor);
    assert.deepEqual(data.leftovers, []); assert.equal(data.buyers.length, 1); assert.equal(data.buyers[0].lines[0].free, true);
    await db.query("delete from audit_log where action='claim.close'");
    await assert.rejects(getClosedClaimExport(db, id, actor), /no conserva el detalle/);
  } finally { await db.close(); }
});
