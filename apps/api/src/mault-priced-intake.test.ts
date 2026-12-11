import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase,getDefaultOperationalUser,replacePriceChartingCache,refreshCardIndexFromPriceCharting,
  recordCoolstuffPriceObservation,listStockForBusiness,getInventoryItem,addInventoryStock,createSale,getMaultConnection,saveMaultConnection,
  claimMaultLease,releaseMaultLease,applyMaultPricedIntake,createIsolatedStockUser } from "@ultimoturno/db";
import type { MaultPricedIntakePreview } from "@ultimoturno/domain";
import { maultService } from "./mault-integration.js";
import { maultFixtureConfig,maultFixtureCopy,maultFixtureProvider } from "./mault-test-fixtures.js";

async function setup() {
  const db=await createOperationalDatabase({driver:"pglite",dataDir:await mkdtemp(path.join(tmpdir(),"ut-mault-priced-"))});
  const actor={...await getDefaultOperationalUser(db),roles:["admin"]},provider=maultFixtureProvider(),rate={value:1234};
  const service=maultService(db,actor,{baseUrl:"https://mault.test/api",apiKey:"mv_fixture_only"},{fetcher:provider.fetcher,exchangeRate:async()=>rate.value});
  const config={...maultFixtureConfig(),autoImport:false,newItemPriceArs:null};
  await service.configure({version:1,config});await service.run(true);
  const add=(id:string,extra:Record<string,unknown>={})=>provider.copies.set(id,maultFixtureCopy(id,"en","Items",{name:"QA Priced",card_id:"qa-priced",tcgplayer_product_id:1001,...extra}));
  return {db,actor,provider,service,rate,add};
}
type Db=Awaited<ReturnType<typeof setup>>["db"];
async function catalog(db:Db,ids=["qa-priced-pc"],price=2) {
  const normalized=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  await replacePriceChartingCache(db,{category:"pokemon",sourceHash:crypto.randomUUID(),rowsReceived:ids.length,rowsSkipped:0,pruneMissing:false,
    rows:ids.map(id=>({priceChartingId:id,canonicalUrl:"https://www.pricecharting.com/game/pokemon-qa/"+id,sourceUrl:"https://www.pricecharting.com",
      productName:"QA Priced",normalizedName:normalized("QA Priced"),expansionName:"QA Expansion",normalizedExpansion:normalized("QA Expansion"),cardNumber:"1",
      loosePriceUsd:price,imageUrl:"",languageGroup:"english",searchKey:"qa priced"}))});
  await refreshCardIndexFromPriceCharting(db);
  await db.query("update card_index_entries set tcgplayer_product_id='1001',tcgplayer_url='https://www.tcgplayer.com/product/1001',match_status='matched' where pricecharting_id=any($1::text[])",[ids]);
  await db.query(`insert into tcgplayer_price_cache_entries(tcgplayer_product_id,sub_type_name,market_price_usd) values('1001','Normal',2.35)
    on conflict(tcgplayer_product_id,sub_type_name) do update set market_price_usd=excluded.market_price_usd`);
}
const input=(preview:MaultPricedIntakePreview)=>({previewId:preview.previewId,snapshotHash:preview.snapshotHash,requestId:crypto.randomUUID()});
const prices=async(db:Db)=>(await db.query<{inventory_item_id:string;manual_override:boolean}>("select * from current_prices order by inventory_item_id")).rows;

test("three approved new copies create one item with UT's quoted price, no fixed/Mault price and no second confirmation",async t=>{
  const f=await setup();t.after(()=>f.db.close());await catalog(f.db);
  for(const id of ["a","b","c"])f.add(id,{price:999999});await f.service.run(true);
  const preview=await f.service.pricedPreview({copyIds:["c","a","b"]});
  assert.equal(preview.canApply,true,JSON.stringify(preview.lines));assert.ok(preview.lines.every(l=>l.inventoryItemId===null&&l.action==="create"));
  assert.ok(preview.lines.every(l=>l.salePrice?.source==="tcgplayer"&&l.salePrice.priceArs===2900&&l.salePrice.priceUsd===2.35));
  assert.deepEqual(preview.lines.map(l=>[l.quantityBefore,l.quantityAfter]),[[0,1],[1,2],[2,3]]);
  assert.equal((await listStockForBusiness(f.db,f.actor.businessId)).items.length,0);assert.equal((await prices(f.db)).length,0);
  const result=await f.service.pricedApply(input(preview));assert.equal(result.imported,3);assert.equal(result.pricedItems.length,1);
  const item=(await listStockForBusiness(f.db,f.actor.businessId)).items[0];
  assert.equal(item.quantityOnHand,3);assert.equal(item.priceArs,2900);assert.equal(item.priceUsd,2.35);assert.ok(item.product.imageUrl);assert.equal(item.priceReferences.tcgplayer.usd,2.35);
  assert.equal((await f.service.status()).config.autoImport,false);assert.equal((await prices(f.db))[0].manual_override,false);
});

test("import reprices only the touched existing item; manual image, reservations and agreed order amounts stay intact",async t=>{
  const f=await setup();t.after(()=>f.db.close());await catalog(f.db);
  const item=await addInventoryStock(f.db,{name:"QA Priced",expansion:"QA Expansion",number:"001",language:"EN",condition:"NM",finish:"normal",location:"Caja QA",
    quantityOnHand:7,priceArs:900,imageUrl:"https://manual.test/qa.webp",priceChartingId:"qa-priced-pc"},f.actor);
  const untouched=await addInventoryStock(f.db,{name:"QA Untouched",expansion:"QA",number:"002",language:"EN",condition:"NM",finish:"normal",quantityOnHand:4,priceArs:9700},f.actor);
  await createSale(f.db,{customerName:"Synthetic package",saleType:"reservation",channel:"claim",lines:[{inventoryItemId:item.id,quantity:2,unitPriceArs:900}]},f.actor);
  const before=(await f.db.query("select * from sale_items order by id")).rows;
  const sales=(await f.db.query("select * from sales order by id")).rows;
  const reserved=(await f.db.query("select * from reservations order by id")).rows;
  const untouchedPrice=(await prices(f.db)).find(p=>p.inventory_item_id===untouched.id);
  f.add("a");await f.service.run(true);const preview=await f.service.pricedPreview({copyIds:["a"]});assert.equal(preview.canApply,true,JSON.stringify(preview));
  await f.service.pricedApply(input(preview));const saved=(await getInventoryItem(f.db,item.id,f.actor.businessId))!;
  assert.equal(saved.quantityOnHand,8);assert.equal(saved.quantityReserved,2);assert.equal(saved.priceArs,2900);assert.equal(saved.product.imageUrl,"https://manual.test/qa.webp");
  assert.deepEqual((await f.db.query("select * from sale_items order by id")).rows,before);assert.deepEqual((await f.db.query("select * from sales order by id")).rows,sales);
  assert.deepEqual((await f.db.query("select * from reservations order by id")).rows,reserved);assert.deepEqual((await prices(f.db)).find(p=>p.inventory_item_id===untouched.id),untouchedPrice);
});

test("one missing/ambiguous/foreign/finish reference blocks the whole batch without creating products or default prices",async t=>{
  const f=await setup();t.after(()=>f.db.close());f.add("a");f.add("missing",{name:"QA Missing",card_id:"qa-missing"});await catalog(f.db);await f.service.run(true);
  const preview=await f.service.pricedPreview({copyIds:["a","missing"]});assert.equal(preview.canApply,false);
  assert.ok(preview.lines.find(l=>l.copyId==="missing")?.reasons.some(r=>r.includes("cotización")));
  await assert.rejects(f.service.pricedApply(input(preview)),/pendientes/);
  assert.equal((await f.db.query("select id from inventory_items where business_id=$1",[f.actor.businessId])).rows.length,0);
  assert.equal((await f.db.query("select id from card_products where business_id=$1",[f.actor.businessId])).rows.length,0);assert.deepEqual(await prices(f.db),[]);
  for(const extra of [{lang:"es",game:"pokemon"},{finish:"foil",foil_type:"Reverse Holo"}]) {
    f.provider.copies.set("a",maultFixtureCopy("a","en","Items",{name:"QA Priced",card_id:"qa-priced",...extra}));await f.service.run(true);
    assert.equal((await f.service.pricedPreview({copyIds:["a"]})).canApply,false);
  }
  f.add("a");await f.service.run(true);await catalog(f.db,["qa-priced-pc","qa-priced-other"]);
  assert.equal((await f.service.pricedPreview({copyIds:["a"]})).canApply,false);assert.deepEqual(await prices(f.db),[]);
});

test("final union of collection tags picks CoolStuff for jugables regardless of copy order, with UT rounding/minimum",async t=>{
  const f=await setup();t.after(()=>f.db.close());await catalog(f.db);
  await recordCoolstuffPriceObservation(f.db,{priceChartingId:"qa-priced-pc",condition:"NM",finish:"normal",status:"matched",priceUsd:3.45,
    coolstuffUrl:"https://www.coolstuffinc.com/p/Pokemon/QA",sourceCondition:"Near Mint",confidence:100});
  const current=await getMaultConnection(f.db,f.actor);await saveMaultConnection(f.db,f.actor,{...current.config,
    collections:current.config.collections.map(c=>({...c,tags:c.id==="qa-supporters"?["jugable"]:c.tags}))},current.version);
  await f.service.run(true); // changed collection rules start a new empty baseline
  f.add("a");f.add("b",{collection:{id:"qa-supporters",name:"Supporters"}});await f.service.run(true);
  const a=await f.service.pricedPreview({copyIds:["a","b"]}),b=await f.service.pricedPreview({copyIds:["b","a"]});
  assert.equal(a.canApply,true);assert.deepEqual(a.lines,b.lines);assert.ok(a.lines.every(l=>l.salePrice?.source==="coolstuff"&&l.salePrice.priceArs===4300));
  await f.service.pricedApply(input(a));assert.equal((await listStockForBusiness(f.db,f.actor.businessId)).items[0].quantityOnHand,2);
  // The same minimum as the general UT repair, not the old claim rounding.
  f.add("floor");await f.service.run(true);f.rate.value=1;
  const floor=await f.service.pricedPreview({copyIds:["floor"]});assert.equal(floor.lines[0].salePrice?.priceArs,800);
});

test("stale quote, exchange rate, prior sale price, source approval/image and expired preview cannot write stock or prices",async t=>{
  const f=await setup();t.after(()=>f.db.close());await catalog(f.db);f.add("a");await f.service.run(true);
  let preview=await f.service.pricedPreview({copyIds:["a"]});f.rate.value=1300;
  await assert.rejects(f.service.pricedApply(input(preview)),/cambiaron/);f.rate.value=1234;
  preview=await f.service.pricedPreview({copyIds:["a"]});await f.db.query("update tcgplayer_price_cache_entries set market_price_usd=9 where tcgplayer_product_id='1001'");
  await assert.rejects(f.service.pricedApply(input(preview)),/cambiaron/);await catalog(f.db);
  preview=await f.service.pricedPreview({copyIds:["a"]});f.provider.breakImages(true);
  await assert.rejects(f.service.pricedApply(input(preview)),/cambiaron/);f.provider.breakImages(false);
  preview=await f.service.pricedPreview({copyIds:["a"]});f.add("a",{is_reviewed:false,needs_review:true,updated_at:"2026-11-21T00:00:00Z"});
  await assert.rejects(f.service.pricedApply(input(preview)),/cambiaron/);
  f.add("a",{updated_at:"2026-11-22T00:00:00Z"});preview=await f.service.pricedPreview({copyIds:["a"]});
  await f.db.query("update idempotency_keys set response_payload=jsonb_set(response_payload,'{preview,expiresAt}','\"2000-01-01T00:00:00Z\"') where key=$1",[`mault-priced-preview:${preview.previewId}`]);
  await assert.rejects(f.service.pricedApply(input(preview)),/venció/);assert.deepEqual(await prices(f.db),[]);
  const item=await addInventoryStock(f.db,{name:"QA Priced",expansion:"QA Expansion",number:"001",language:"EN",condition:"NM",finish:"normal",location:"Caja QA",quantityOnHand:2,priceArs:900},f.actor);
  preview=await f.service.pricedPreview({copyIds:["a"]});await f.db.query("update current_prices set price_ars=950 where inventory_item_id=$1",[item.id]);
  await assert.rejects(f.service.pricedApply(input(preview)),/cambiaron/);assert.equal((await getInventoryItem(f.db,item.id,f.actor.businessId))?.quantityOnHand,2);
});

test("stock, price, links and receipt roll back atomically; retries and concurrent requests never duplicate or reprice repeated copies",async t=>{
  const f=await setup();t.after(()=>f.db.close());await catalog(f.db);f.add("a");await f.service.run(true);
  const preview=await f.service.pricedPreview({copyIds:["a"]}),body=input(preview);
  await f.db.exec("create function reject_priced_qa() returns trigger language plpgsql as $$ begin if NEW.action='mault.priced_import' then raise exception 'Injected priced failure'; end if; return NEW; end $$; create trigger reject_priced_qa before insert on audit_log for each row execute function reject_priced_qa();");
  await assert.rejects(f.service.pricedApply(body),/Injected priced failure/);assert.deepEqual(await prices(f.db),[]);
  assert.equal((await f.db.query("select id from external_identifiers where business_id=$1",[f.actor.businessId])).rows.length,0);
  assert.equal((await f.service.preview({})).copies[0].appliedAt,null);
  await f.db.exec("drop trigger reject_priced_qa on audit_log");
  const {token}=await claimMaultLease(f.db,f.actor);
  const results=await Promise.all([applyMaultPricedIntake(f.db,f.actor,body,1234,token),applyMaultPricedIntake(f.db,f.actor,body,1234,token)]);
  await releaseMaultLease(f.db,f.actor,token);assert.deepEqual(results[0],results[1]);assert.equal(results[0].imported,1);
  const item=(await listStockForBusiness(f.db,f.actor.businessId)).items[0];await f.db.query("update current_prices set price_ars=7777 where inventory_item_id=$1",[item.id]);
  f.provider.breakImages(true);f.rate.value=9999;
  assert.deepEqual(await f.service.pricedApply(body),results[0]); // same request returns original receipt, even offline/stale
  f.provider.breakImages(false);const repeated=await f.service.pricedApply({...body,requestId:crypto.randomUUID()});
  assert.equal(repeated.repeated,1);assert.deepEqual(repeated.pricedItems,[]);
  assert.equal((await getInventoryItem(f.db,item.id,f.actor.businessId))?.priceArs,7777);assert.equal((await getInventoryItem(f.db,item.id,f.actor.businessId))?.quantityOnHand,1);
  await assert.rejects(f.service.pricedApply({...body,snapshotHash:"b".repeat(64)}),/otros datos/);
});

test("actor/business/admin scopes, client price injection, historical copies and saved manual policy are enforced",async t=>{
  const f=await setup();t.after(()=>f.db.close());await catalog(f.db);f.add("a");await f.service.run(true);
  const preview=await f.service.pricedPreview({copyIds:["a"]}),body=input(preview);
  const otherActor=maultService(f.db,{...f.actor,id:crypto.randomUUID()},{baseUrl:"https://mault.test/api",apiKey:"mv_fixture_only"},{fetcher:f.provider.fetcher});
  await assert.rejects(otherActor.pricedApply(body),/sesión/);
  const foreign=await createIsolatedStockUser(f.db,{businessName:"Mault scope QA",displayName:"QA",email:"mault-price-scope@qa.test",password:"qa-only-password",requestId:crypto.randomUUID()},f.actor);
  await assert.rejects(maultService(f.db,{...f.actor,businessId:foreign.business.id},null).pricedApply(body),/sesión/);
  assert.throws(()=>maultService(f.db,{...f.actor,roles:["stock_owner"]},null),/administrador/);
  await assert.rejects(f.service.pricedApply({...body,priceArs:1}),/inválida/);await assert.rejects(f.service.pricedPreview({copyIds:["a"],priceArs:1}));
  for(const ids of [[],["a","a"],["a","b","c","d"],["not-owned"]])await assert.rejects(f.service.pricedPreview({copyIds:ids}));
  for(const key of ["autoImport","acceptRecordedCondition","requireReviewed"] as const) {
    const c=await getMaultConnection(f.db,f.actor);await saveMaultConnection(f.db,f.actor,{...c.config,[key]:key==="autoImport"},c.version);
    await assert.rejects(f.service.pricedApply({...body,requestId:crypto.randomUUID()}),/automática/);
    const changed=await getMaultConnection(f.db,f.actor);await saveMaultConnection(f.db,f.actor,{...changed.config,autoImport:false,acceptRecordedCondition:true,requireReviewed:true},changed.version);
  }
  await f.db.query("update mault_copies set status='baseline' where business_id=$1",[f.actor.businessId]);
  await assert.rejects(f.service.pricedPreview({copyIds:["a"]}),/nuevas/);assert.deepEqual(await prices(f.db),[]);
});
