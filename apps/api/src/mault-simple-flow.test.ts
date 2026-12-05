import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase, getDefaultOperationalUser, addInventoryStock, getMaultConnection, saveMaultConnection,
  applyMaultCopies, createIsolatedStockUser } from "@ultimoturno/db";
import { maultService } from "./mault-integration.js";
import { maultFixtureConfig, maultFixtureCopy, maultFixtureProvider } from "./mault-test-fixtures.js";
import { maultCopyFingerprint, normalizeMaultCopy } from "@ultimoturno/domain";

test("Mault complete reading and historical sample preserve prices, scopes and receipts", async t => {
  const db = await createOperationalDatabase({ driver: "pglite", dataDir: await mkdtemp(path.join(tmpdir(), "ut-mault-simple-")) });
  t.after(() => db.close());
  const actor = { ...await getDefaultOperationalUser(db), roles: ["admin"] }, provider = maultFixtureProvider();
  const service = maultService(db, actor, { baseUrl: "https://mault.test/api", apiKey: "mv_fixture_only" }, { fetcher: provider.fetcher });
  const item = await addInventoryStock(db, { name: "QA Mault en", expansion: "QA Expansion", number: "001", language: "EN", condition: "NM", finish: "normal", location: "Caja QA", quantityOnHand: 7, priceArs: 1400 }, actor);
  const otherItem = await addInventoryStock(db, { name: "QA Mault en", expansion: "QA Expansion", number: "002", language: "EN", condition: "NM", finish: "normal", location: "Caja QA", quantityOnHand: 4, priceArs: 3000 }, actor);
  await db.query("update current_prices set price_ars=1250.50,price_usd=2.75,manual_override=true where inventory_item_id=$1", [item.id]);
  await db.query("update inventory_items set quantity_reserved=2 where id=$1", [item.id]);
  const prices = async () => (await db.query("select * from current_prices order by inventory_item_id")).rows;
  const beforePrices = await prices();
  const quantity = async () => (await db.query<{quantity_on_hand:number;quantity_reserved:number}>("select quantity_on_hand,quantity_reserved from inventory_items where id=$1", [item.id])).rows[0];
  for (const id of ["sample-1", "sample-2", "sample-3"]) provider.copies.set(id, maultFixtureCopy(id, "en"));
  await service.configure({ version: 1, config: maultFixtureConfig() }); // autoImport ON: safe reading must still never import.
  const first = await service.run(true);
  assert.equal(first.imported, 0); assert.equal(first.more, false);
  assert.deepEqual(await quantity(), {quantity_on_hand:7,quantity_reserved:2});
  provider.copies.set("later", maultFixtureCopy("later", "en"));
  await service.run(true);
  assert.equal((await service.preview({})).totals.pending, 1);
  assert.equal((await db.query("select copy_id from mault_copies where applied_at is not null")).rows.length, 0);
  assert.deepEqual(await prices(), beforePrices);
  await assert.rejects(service.sample({copyIds:["sample-1"],conditionConfirmed:true}), /automatica/);
  const connection = await getMaultConnection(db, actor);
  await saveMaultConnection(db, actor, {...connection.config,autoImport:false,newItemPriceArs:null}, connection.version);
  const input = {copyIds:["sample-1","sample-2","sample-3"],conditionConfirmed:true};
  const preview = await service.sample(input);
  const expected = preview.lines.map(line => ({copyId:line.copy.copyId,fingerprint:maultCopyFingerprint(line.copy.copy),inventoryItemId:line.inventoryItemId!}));
  const confirmation = {...input,confirmNotCounted:true,expected};
  assert.equal(preview.canApply, true);
  assert.deepEqual(preview.lines.map(l => [l.quantityBefore,l.quantityAfter,l.priceArs,l.priceUsd]), [[7,8,1250.5,2.75],[8,9,1250.5,2.75],[9,10,1250.5,2.75]]);
  assert.deepEqual(await quantity(), {quantity_on_hand:7,quantity_reserved:2});
  assert.deepEqual(await prices(), beforePrices);
  assert.equal((await service.preview({})).totals.baseline, 3); // Verification does not authorize/import history.
  await assert.rejects(service.apply(input,true), /contabilizadas/);
  for (const copyIds of [[],["sample-1","sample-1"],[...input.copyIds,"later"]]) await assert.rejects(service.sample({...input,copyIds}));
  await assert.rejects(service.sample({...input,copyIds:["not-owned"]}), /pertenece/);
  const foreign = await createIsolatedStockUser(db, {businessName:"Mault other QA",displayName:"Other QA",email:"mault-simple-other@qa.test",password:"qa-only-password",requestId:crypto.randomUUID()},actor);
  const other = maultService(db,{...actor,businessId:foreign.business.id},{baseUrl:"https://mault.test/api",apiKey:"mv_fixture_only"},{fetcher:provider.fetcher});
  await assert.rejects(other.sample(input));
  assert.throws(() => maultService(db,{...actor,roles:["stock_owner"]},null), /administrador/);
  // A different number and new inventory price must never be silently created.
  provider.copies.set("later",maultFixtureCopy("later","en","Items",{card_id:"qa-en-003",collector_number:"003",updated_at:"2026-11-21T00:00:00Z"}));
  await service.run(true);
  const blocked = await service.sample({copyIds:["later"],conditionConfirmed:true});
  assert.equal(blocked.canApply,false); assert.ok(blocked.lines[0].reasons.some(r=>r.includes("coincidencia")));
  await assert.rejects(service.apply({copyIds:["later"],conditionConfirmed:true,confirmNotCounted:true,expected:[{copyId:"later",fingerprint:maultCopyFingerprint(normalizeMaultCopy(provider.copies.get("later"))),inventoryItemId:item.id}]},true), /existentes/);
  assert.deepEqual(await prices(),beforePrices);
  // The reviewed identity must not silently switch to another existing stock item.
  const original = provider.copies.get("sample-1")!;
  provider.copies.set("sample-1",{...original,card_id:"qa-en-002",collector_number:"002",updated_at:"2026-11-22T00:00:00Z"});
  await assert.rejects(service.apply(confirmation,true), /identidad cambio/);
  assert.deepEqual(await quantity(),{quantity_on_hand:7,quantity_reserved:2});
  assert.equal((await db.query<{quantity_on_hand:number}>("select quantity_on_hand from inventory_items where id=$1",[otherItem.id])).rows[0].quantity_on_hand,4);
  // The same rejection holds when a reader has already staged the changed identity.
  await service.run(true);
  await assert.rejects(applyMaultCopies(db,actor,input.copyIds,{confirmHistory:true,conditionConfirmed:true,existingOnly:true,expected}), /identidad cambio/);
  provider.copies.set("sample-1",{...original,updated_at:"2026-11-23T00:00:00Z"});
  await service.sample(input);
  await db.exec("create function reject_simple_qa() returns trigger language plpgsql as $$ begin if NEW.action='mault.import' then raise exception 'Injected sample failure'; end if; return NEW; end $$; create trigger reject_simple_qa before insert on audit_log for each row execute function reject_simple_qa();");
  await assert.rejects(service.apply(confirmation,true), /Injected sample failure/);
  assert.deepEqual(await quantity(),{quantity_on_hand:7,quantity_reserved:2}); assert.deepEqual(await prices(),beforePrices);
  await db.exec("drop trigger reject_simple_qa on audit_log; drop function reject_simple_qa();");
  const result = await service.apply(confirmation,true);
  assert.equal(result.imported,3); assert.deepEqual(await quantity(),{quantity_on_hand:10,quantity_reserved:2});
  assert.deepEqual(await prices(),beforePrices);
  const retries = await Promise.all([applyMaultCopies(db,actor,input.copyIds,{confirmHistory:true,conditionConfirmed:true,existingOnly:true,expected}),applyMaultCopies(db,actor,input.copyIds,{confirmHistory:true,conditionConfirmed:true,existingOnly:true,expected})]);
  assert.ok(retries.every(r=>r.imported===0&&r.repeated===3)); assert.deepEqual(await quantity(),{quantity_on_hand:10,quantity_reserved:2});
  const current = await getMaultConnection(db,actor);
  await saveMaultConnection(db,actor,{...current.config,autoImport:true},current.version);
  await assert.rejects(applyMaultCopies(db,actor,input.copyIds,{confirmHistory:true,conditionConfirmed:true,existingOnly:true,expected}), /automatica/);
});
