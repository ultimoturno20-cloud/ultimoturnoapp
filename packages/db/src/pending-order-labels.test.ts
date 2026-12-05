import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase, getDefaultOperationalUser, upsertInventoryItem, createClaimSession,
  replacePriceChartingCache, addPriceChartingCardsToClaim, addClaimFree, getPendingOrderLabels } from "./index.js";

test("pending labels include all pending reservations across sources, group buyers and never write", async () => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-pending-labels-")) });
  try {
    const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
    const item = await upsertInventoryItem(db, { sku: "LABEL-QA", name: "Pikachu", expansion: "151", number: "025/165",
      language: "EN", condition: "NM", finish: "normal", quantityOnHand: 999, priceArs: 800 }, actor);
    await replacePriceChartingCache(db, { category: "pokemon-cards", sourceHash: "labels-qa", rowsReceived: 2, rowsSkipped: 0,
      rows: ["legacy", "catalog"].map((id, i) => ({ priceChartingId: id, canonicalUrl: "", sourceUrl: "", productName: "QA " + id,
        normalizedName: id, expansionName: "Promos", normalizedExpansion: "promos", cardNumber: "00" + (i + 1), loosePriceUsd: 1, imageUrl: "", searchKey: id })) });
    const claimId = (await createClaimSession(db, { name: "Unchanged active QA" }, actor)).activeClaim!.id;
    const card = (await addPriceChartingCardsToClaim(db, ["legacy"], actor)).cards[0];
    const free = (await addClaimFree(db, { buyer: "Free QA", finalName: "Premio", expansionName: "Promos", quantity: 1 }, actor)).frees[0];
    const otherBusiness = crypto.randomUUID(), otherClaim = crypto.randomUUID(), otherCard = crypto.randomUUID();
    await db.query("insert into businesses (id,name,slug) values ($1,'Other QA',$2)", [otherBusiness, "other-" + otherBusiness]);
    await db.query("insert into claim_sessions (id,business_id,name,status) values ($1,$2,'Other claim','open')", [otherClaim, otherBusiness]);
    await db.query("insert into claim_cards (id,business_id,claim_id,pricecharting_id,product_name,expansion_name,card_number) values ($1,$2,$3,'other-qa','Other private card','Other set','999')", [otherCard, otherBusiness, otherClaim]);
    const orders = Array.from({ length: 140 }, (_, i) => ({ id: crypto.randomUUID(), line: crypto.randomUUID(), index: i,
      buyer: i < 2 ? "Same buyer" : "Buyer QA " + i,
      status: ({ 2: "packed", 3: "paid", 4: "delivered", 5: "cancelled" } as Record<number, string>)[i] || "pending",
      kind: i === 6 ? "sale" : "reservation", ars: i === 1 || i === 7 ? 0 : i === 0 ? 1234.56 : 900, usd: i === 1 ? 4.68 : 0,
      quantity: i === 1 ? 2 : 1, item: [7, 8, 9, 10, 11].includes(i) ? null : item.id,
      reference: i === 7 ? "claim:" + claimId + ":free:" + free.id : i === 10 ? "claim:" + otherClaim + ":" + otherCard : i === 11 ? "claim:" + claimId + ":" + card.id : "",
      sku: i === 8 ? "PKM-PC-catalog" : "", name: i === 7 ? "FREE - Premio" : "Manual line " + i
    }));
    const json = JSON.stringify(orders);
    await db.query(`insert into sales (id,business_id,customer_name,sale_type,status,channel,total_ars,total_usd,amount_paid_ars)
      select id,$2,buyer,kind,status,case when index%2=0 then 'claim' else 'manual' end,ars,usd,case when index=0 then 1000 else 0 end
      from jsonb_to_recordset($1::jsonb) as x(id uuid,buyer text,kind text,status text,ars numeric,usd numeric,index integer)`, [json, actor.businessId]);
    await db.query(`insert into sale_items (id,business_id,sale_id,inventory_item_id,quantity,unit_price_ars,unit_price_usd,line_total_ars,line_total_usd,price_currency,display_name,sku_snapshot,source_reference)
      select line,$2,id,item,quantity,ars/quantity,usd/quantity,ars,usd,case when index=7 then 'FREE' when usd>0 then 'USD' else 'ARS' end,name,sku,reference
      from jsonb_to_recordset($1::jsonb) as x(line uuid,id uuid,item uuid,quantity integer,ars numeric,usd numeric,index integer,name text,sku text,reference text)`, [json, actor.businessId]);
    await db.query("insert into sales (id,business_id,customer_name,sale_type,status,total_ars) values ($1,$2,'Foreign buyer','reservation','pending',99)", [crypto.randomUUID(), otherBusiness]);
    const snapshot = async () => {
      const result: unknown[] = [];
      for (const table of ["sales", "sale_items", "inventory_items", "reservations", "claim_cards", "claim_sessions", "claim_frees", "audit_log", "store_orders"]) {
        result.push((await db.query(`select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb) as data from "${table}" t`)).rows);
      }
      return result;
    };
    // A second line repeats the joined total, but must not add it twice.
    await db.query("insert into sale_items (id,business_id,sale_id,quantity,unit_price_ars,line_total_ars,price_currency,display_name) values ($1,$2,$3,1,0,0,'FREE','Bonus')", [crypto.randomUUID(), actor.businessId, orders[0].id]);
    for (const [index, expansion, number, finish] of [[0,"Team Up","025/165","normal"], [1,"151","026/165","normal"], [2,"151","025/165","holo"]] as const) {
      const distinct = await upsertInventoryItem(db, { sku: "LABEL-IDENTITY-" + index, name: "Pikachu", expansion, number,
        language: "EN", condition: "NM", finish, quantityOnHand: 3, priceArs: 800 }, actor);
      await db.query("insert into sale_items (id,business_id,sale_id,inventory_item_id,quantity,unit_price_ars,line_total_ars,price_currency,display_name) values ($1,$2,$3,$4,1,0,0,'FREE','Pikachu')", [crypto.randomUUID(), actor.businessId, orders[0].id, distinct.id]);
    }
    for (let index = 0; index < 2; index++) await db.query("insert into sale_items (id,business_id,sale_id,quantity,unit_price_ars,line_total_ars,price_currency,display_name) values ($1,$2,$3,1,0,0,'FREE','Mystery')", [crypto.randomUUID(), actor.businessId, orders[0].id]);
    const before = await snapshot();
    const data = await getPendingOrderLabels(db, actor);
    assert.equal(data.consolidateCards, true);
    assert.equal(data.buyers.length, 134); // All 135 eligible orders, grouped into 134 buyers.
    const same = data.buyers.filter(label => label.buyer === "Same buyer");
    assert.equal(same.length, 1); assert.equal(same[0].totalArs, 1234.56); assert.equal(same[0].totalUsd, 4.68);
    assert.equal(same[0].lines.length, 8); assert.equal(same[0].units, 9);
    assert.ok(same[0].lines.filter(line => !line.free).every(line => line.name === "Pikachu - 151 - #025/165"));
    assert.equal(new Set(same[0].lines.filter(line => !line.free).map(line => line.identityKey)).size, 1);
    assert.ok(same[0].lines.filter(line => !line.free).every(line => Boolean(line.identityKey)));
    assert.equal(new Set(same[0].lines.filter(line => line.name.startsWith("Pikachu")).map(line => line.identityKey)).size, 4);
    assert.ok(same[0].lines.some(line => line.name === "Pikachu - Team Up - #025/165"));
    assert.ok(same[0].lines.some(line => line.name === "Pikachu - 151 - #026/165"));
    assert.equal(new Set(same[0].lines.filter(line => line.name === "Mystery").map(line => line.identityKey)).size, 2);
    assert.equal(data.buyers.find(label => label.buyer === "Buyer QA 7")!.lines[0].name, "Premio - Promos");
    assert.equal(data.buyers.find(label => label.buyer === "Buyer QA 8")!.lines[0].name, "QA catalog - Promos - #002");
    assert.equal(data.buyers.find(label => label.buyer === "Buyer QA 9")!.lines[0].name, "Manual line 9");
    assert.equal(data.buyers.find(label => label.buyer === "Buyer QA 10")!.lines[0].name, "Manual line 10");
    assert.equal(data.buyers.find(label => label.buyer === "Buyer QA 11")!.lines[0].name, "QA legacy - Promos - #001");
    assert.ok(!data.buyers.some(label => label.buyer === "Foreign buyer"));
    assert.equal((await getPendingOrderLabels(db, { ...actor, businessId: otherBusiness })).buyers.length, 1);
    await assert.rejects(getPendingOrderLabels(db, { ...actor, roles: ["stock_owner"] }), { statusCode: 403 });
    await assert.rejects(getPendingOrderLabels(db, { ...actor, roles: ["reseller"] }), { statusCode: 403 });
    assert.deepEqual(await getPendingOrderLabels(db, actor), data);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual((await getPendingOrderLabels(db, { ...actor, businessId: crypto.randomUUID() })).buyers, []);
  } finally { await db.close(); }
});

test("buyer grouping normalizes case/spaces, sums cents exactly and keeps unidentified orders separate", async () => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-label-buyer-group-")) });
  try {
    const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] };
    for (const [name, ars, usd] of [[" Cents   QA ", 0.1, 0], ["cents qa", 0.2, 0], ["CENTS QA", 0, 0.1], ["cents  QA", 0, 0.2], ["", 100, 0], ["   ", 200, 0], ["Sin nombre", 300, 0], ["CentsQA", 9, 0]] as const) {
      await db.query("insert into sales (id,business_id,customer_name,sale_type,status,total_ars,total_usd) values ($1,$2,$3,'reservation','pending',$4,$5)", [crypto.randomUUID(), actor.businessId, name, ars, usd]);
    }
    const data = await getPendingOrderLabels(db, actor);
    assert.equal(data.buyers.length, 5);
    const cents = data.buyers.find(buyer => buyer.buyer.toLowerCase() === "cents qa")!;
    assert.equal(cents.totalArs, 0.3); assert.equal(cents.totalUsd, 0.3);
    assert.deepEqual(cents.lines, []);
    assert.deepEqual(data.buyers.filter(buyer => buyer.buyer === "Sin nombre").map(buyer => buyer.totalArs).sort((a,b) => a-b), [100,200,300]);
    assert.equal(data.buyers.find(buyer => buyer.buyer === "CentsQA")!.totalArs, 9);
  } finally { await db.close(); }
});
