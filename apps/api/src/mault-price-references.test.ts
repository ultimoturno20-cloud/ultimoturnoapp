import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createOperationalDatabase,getDefaultOperationalUser,replacePriceChartingCache,refreshCardIndexFromPriceCharting,
  recordCoolstuffPriceObservation,listStockForBusiness,getInventoryItem,addInventoryStock,listCoolstuffPriceTargets } from "@ultimoturno/db";
import { maultService } from "./mault-integration.js";
import { maultFixtureConfig,maultFixtureCopy,maultFixtureProvider } from "./mault-test-fixtures.js";

async function setup() {
  const db=await createOperationalDatabase({driver:"pglite",dataDir:await mkdtemp(path.join(tmpdir(),"ut-mault-refs-"))});
  const actor={...await getDefaultOperationalUser(db),roles:["admin"]},provider=maultFixtureProvider();
  const service=maultService(db,actor,{baseUrl:"https://mault.test/api",apiKey:"mv_fixture_only"},{fetcher:provider.fetcher});
  await service.configure({version:1,config:maultFixtureConfig()});await service.run();
  return {db,actor,provider,service};
}
type Db=Awaited<ReturnType<typeof setup>>["db"];
async function catalog(db:Db,rows:Array<{id:string;name:string;number?:string;tcg?:string;price?:number;expansion?:string}>) {
  const normalized=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  await replacePriceChartingCache(db,{category:"pokemon",sourceHash:crypto.randomUUID(),rowsReceived:rows.length,rowsSkipped:0,pruneMissing:false,
    rows:rows.map(r=>({priceChartingId:r.id,canonicalUrl:"https://www.pricecharting.com/game/pokemon-qa/"+r.id,sourceUrl:"https://www.pricecharting.com",productName:r.name,
      normalizedName:normalized(r.name),expansionName:r.expansion||"QA Expansion",normalizedExpansion:normalized(r.expansion||"QA Expansion"),cardNumber:r.number||"1",loosePriceUsd:r.price??2,imageUrl:"",languageGroup:"english",searchKey:normalized(r.name)}))});
  await refreshCardIndexFromPriceCharting(db);
  for(const r of rows)if(r.tcg)await db.query("update card_index_entries set tcgplayer_product_id=$2,tcgplayer_url=$3,match_status='matched' where pricecharting_id=$1",[r.id,r.tcg,"https://www.tcgplayer.com/product/"+r.tcg]);
}
async function tcg(db:Db,id:string,subtype:string,price:number) {
  await db.query(`insert into tcgplayer_price_cache_entries(tcgplayer_product_id,sub_type_name,market_price_usd) values($1,$2,$3)
    on conflict(tcgplayer_product_id,sub_type_name) do update set market_price_usd=excluded.market_price_usd`,[id,subtype,price]);
}
async function cs(db:Db,id:string,finish="normal") {
  await recordCoolstuffPriceObservation(db,{priceChartingId:id,condition:"NM",finish,status:"matched",priceUsd:3.45,coolstuffUrl:"https://www.coolstuffinc.com/p/Pokemon/QA",sourceCondition:"Near Mint",confidence:100});
}

test("Mault attaches all three live references without changing sale prices, images, reservations or quantity on retry",async t=>{
  const {db,actor,provider,service}=await setup();t.after(()=>db.close());
  await catalog(db,[{id:"qa-pc-one",name:"QA Reference",tcg:"1001",expansion:"Pokemon QA Expansion"}]);await tcg(db,"1001","Normal",2.35);await cs(db,"qa-pc-one");
  provider.copies.set("qa-one",maultFixtureCopy("qa-one","en","Items",{name:"QA Reference",card_id:"qa-ref-one",tcgplayer_product_id:1001}));
  await service.run();
  const first=(await listStockForBusiness(db,actor.businessId)).items[0];
  assert.equal(first.priceReferences.priceCharting.usd,2);assert.equal(first.priceReferences.tcgplayer.usd,2.35);assert.equal(first.priceReferences.coolstuff.usd,3.45);
  assert.equal(first.priceArs,1000);assert.equal(first.quantityOnHand,1);assert.ok(first.product.imageUrl);
  const saved=(await service.preview({})).copies[0];assert.equal(saved.status,"imported");assert.deepEqual(saved.reasons,[]);
  await db.query("update current_prices set price_ars=12300,price_usd=8 where inventory_item_id=$1",[first.id]);
  await db.query("update inventory_items set quantity_reserved=1 where id=$1",[first.id]);
  await tcg(db,"1001","Normal",7.35);
  await service.run();await service.apply({copyIds:["qa-one"]});
  const updated=(await getInventoryItem(db,first.id,actor.businessId))!;
  assert.equal(updated.quantityOnHand,1);assert.equal(updated.quantityReserved,1);assert.equal(updated.priceArs,12300);assert.equal(updated.priceUsd,8);
  assert.equal(updated.priceReferences.tcgplayer.usd,7.35);assert.equal(updated.product.imageUrl,first.product.imageUrl);
  provider.copies.set("qa-two",maultFixtureCopy("qa-two","en","Items",{name:"QA Reference",card_id:"qa-ref-one",tcgplayer_product_id:1001}));await service.run();
  const added=(await getInventoryItem(db,first.id,actor.businessId))!;
  assert.equal(added.quantityOnHand,2);assert.equal(added.quantityReserved,1);assert.equal(added.priceArs,12300);assert.equal(added.priceUsd,8);
  await db.query("update card_variants set language='ES' where id=$1",[added.variant.id]);
  const edited=(await getInventoryItem(db,first.id,actor.businessId))!;
  assert.equal(edited.priceReferences.priceCharting.usd,null);assert.equal(edited.priceReferences.tcgplayer.usd,null);assert.equal(edited.priceReferences.coolstuff.usd,null);
  assert.equal(edited.priceArs,12300);
  const other={...actor,businessId:crypto.randomUUID()};
  assert.equal((await maultService(db,other,null).preview({})).copies.length,0);
  assert.equal(await getInventoryItem(db,first.id,other.businessId),null);
});

test("Mault retries missing references after catalog arrival without reimport, and never substitutes a normal price for reverse",async t=>{
  const {db,actor,provider,service}=await setup();t.after(()=>db.close());
  provider.copies.set("late",maultFixtureCopy("late","en","Tools",{name:"QA Late",card_id:"qa-late",tcgplayer_product_id:1002}));
  await service.run();
  const first=(await listStockForBusiness(db,actor.businessId)).items[0];
  assert.equal(first.priceReferences.priceCharting.usd,null);assert.equal(first.quantityOnHand,1);assert.ok((await service.preview({})).copies[0].reasons.length);
  await catalog(db,[{id:"qa-late-pc",name:"QA Late",tcg:"1002"}]);await tcg(db,"1002","Normal",5);await cs(db,"qa-late-pc");
  await service.run();
  assert.equal((await getInventoryItem(db,first.id,actor.businessId))?.priceReferences.tcgplayer.usd,5);
  assert.equal((await getInventoryItem(db,first.id,actor.businessId))?.quantityOnHand,1);
  await catalog(db,[{id:"qa-reverse",name:"QA Reverse [Reverse Holo]",tcg:"1003"}]);await tcg(db,"1003","Normal",99);
  provider.copies.set("reverse",maultFixtureCopy("reverse","en","Items",{name:"QA Reverse",card_id:"qa-reverse",finish:"foil",foil_type:"Reverse Holo",tcgplayer_product_id:1003}));
  await service.run();
  const reverse=(await listStockForBusiness(db,actor.businessId)).items.find(i=>i.product.name==="QA Reverse")!;
  assert.equal(reverse.priceReferences.priceCharting.usd,2);assert.equal(reverse.priceReferences.tcgplayer.usd,null,JSON.stringify((await db.query("select copy_id,reference_links from mault_copies")).rows));
  await tcg(db,"1003","Reverse Holofoil",6);
  assert.equal((await getInventoryItem(db,reverse.id,actor.businessId))?.priceReferences.tcgplayer.usd,6);
  assert.ok((await listCoolstuffPriceTargets(db,actor.businessId)).targets.some(target=>target.priceChartingId==="qa-reverse"&&target.finish==="reverse"));
});

test("Mault reference links and receipt roll back together; retry associates prices once",async t=>{
  const {db,actor,provider,service}=await setup();t.after(()=>db.close());
  await catalog(db,[{id:"qa-rollback-pc",name:"QA Rollback",tcg:"1005"}]);await tcg(db,"1005","Normal",4);await cs(db,"qa-rollback-pc");
  provider.copies.set("rollback",maultFixtureCopy("rollback","en","Items",{name:"QA Rollback",card_id:"qa-rollback",tcgplayer_product_id:1005}));
  await db.exec("create function reject_mault_ref_qa() returns trigger language plpgsql as $$ begin if NEW.action='mault.import' then raise exception 'Injected reference receipt failure'; end if; return NEW; end $$; create trigger reject_mault_ref_qa before insert on audit_log for each row execute function reject_mault_ref_qa();");
  await service.run();
  assert.equal((await listStockForBusiness(db,actor.businessId)).items.length,0);
  assert.equal((await db.query("select id from external_identifiers where business_id=$1",[actor.businessId])).rows.length,0);
  assert.equal((await service.preview({})).copies[0].appliedAt,null);
  await db.exec("drop trigger reject_mault_ref_qa on audit_log");
  assert.equal((await service.apply({copyIds:["rollback"]})).imported,1);
  assert.equal((await service.apply({copyIds:["rollback"]})).repeated,1);
  const item=(await listStockForBusiness(db,actor.businessId)).items[0];
  assert.equal(item.quantityOnHand,1);assert.equal(item.priceReferences.tcgplayer.usd,4);assert.equal(item.priceArs,1000);
});

test("Mault leaves ambiguous, wrong-edition, foreign-language and mismatched TCG links pending, preserving human links",async t=>{
  const {db,actor,provider,service}=await setup();t.after(()=>db.close());
  await catalog(db,[{id:"qa-amb-a",name:"QA Ambiguous"},{id:"qa-amb-b",name:"QA Ambiguous"},{id:"qa-other-set",name:"QA Wrong Set",expansion:"Other Expansion"},
    {id:"qa-denominator",name:"QA Denominator",number:"001/100"},{id:"qa-spanish",name:"QA Spanish"},{id:"qa-tcg-conflict",name:"QA Conflict",tcg:"1004"},{id:"qa-human",name:"QA Human"}]);
  await tcg(db,"1004","Normal",98);
  const rows=[{id:"amb",name:"QA Ambiguous"},{id:"wrong-set",name:"QA Wrong Set"},{id:"denominator",name:"QA Denominator",collector_number:"001/099"},
    {id:"spanish",name:"QA Spanish",lang:"es"},{id:"conflict",name:"QA Conflict",tcgplayer_product_id:9999}];
  for(const row of rows)provider.copies.set(row.id,maultFixtureCopy(row.id,"en","Items",{...row,card_id:"qa-"+row.id}));
  for(let i=0;i<3;i++)await service.run();
  const stock=(await listStockForBusiness(db,actor.businessId)).items;
  assert.equal(stock.length,5);
  for(const name of ["QA Ambiguous","QA Wrong Set","QA Denominator","QA Spanish"]){const item=stock.find(i=>i.product.name===name)!;assert.equal(item.priceReferences.priceCharting.usd,null);assert.equal(item.priceReferences.tcgplayer.usd,null);}
  const conflict=stock.find(i=>i.product.name==="QA Conflict")!;assert.equal(conflict.priceReferences.priceCharting.usd,2);assert.equal(conflict.priceReferences.tcgplayer.usd,null);
  const human=await addInventoryStock(db,{name:"QA Human",expansion:"QA Expansion",number:"001",language:"EN",condition:"NM",finish:"normal",quantityOnHand:2,priceArs:7500,priceChartingId:"qa-human",location:"Caja QA"},actor);
  provider.copies.set("human",maultFixtureCopy("human","en","Items",{name:"QA Human",card_id:"qa-human"}));await service.run();
  assert.equal((await getInventoryItem(db,human.id,actor.businessId))?.priceArs,7500);
  assert.equal((await getInventoryItem(db,human.id,actor.businessId))?.priceReferences.priceCharting.priceChartingId,"qa-human");
});
