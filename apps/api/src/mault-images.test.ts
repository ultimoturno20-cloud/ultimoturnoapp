import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {createOperationalDatabase,getDefaultOperationalUser,addInventoryStock,claimMaultLease,releaseMaultLease,saveMaultCopyImage,applyMaultCopies,createIsolatedStockUser} from "@ultimoturno/db";
import {maultService} from "./mault-integration.js";
import {maultFixtureConfig,maultFixtureCopy,maultFixtureProvider} from "./mault-test-fixtures.js";
import {maultCopyFingerprint} from "@ultimoturno/domain";

test("Mault image-only lookup preserves eligibility, order, receipts, stock, prices and manual overrides",async t=>{
  const db=await createOperationalDatabase({driver:"pglite",dataDir:await mkdtemp(path.join(tmpdir(),"ut-mault-images-"))});t.after(()=>db.close());
  const actor={...await getDefaultOperationalUser(db),roles:["admin"]},provider=maultFixtureProvider();
  provider.copies.set("image-a",maultFixtureCopy("image-a","en"));provider.copies.set("image-b",maultFixtureCopy("image-b","en"));provider.copies.set("image-c",maultFixtureCopy("image-c","en","Items",{card_id:"qa-en-c"}));
  const source={baseUrl:"https://mault.test/api",apiKey:"mv_fixture_only"};const service=maultService(db,actor,source,{fetcher:provider.fetcher});
  const item=await addInventoryStock(db,{name:"Manual image QA",expansion:"QA",number:"99",language:"EN",condition:"NM",finish:"normal",quantityOnHand:7,priceArs:1400,imageUrl:"https://manual.test/preserved.png"},actor);
  await db.query("update current_prices set price_ars=1250.50,price_usd=2.75,manual_override=true where inventory_item_id=$1",[item.id]);
  await db.query("update inventory_items set quantity_reserved=2 where id=$1",[item.id]);
  await service.configure({version:1,config:{...maultFixtureConfig(),autoImport:false,acceptRecordedCondition:false,newItemPriceArs:null}});await service.run(true);
  const operational=async()=>JSON.stringify(await Promise.all([db.query("select * from inventory_items order by id"),db.query("select * from current_prices order by inventory_item_id"),db.query("select * from card_products order by id"),db.query("select * from inventory_movements order by id")]));
  const before=await operational();
  const metadata=async()=>JSON.stringify((await db.query("select business_id,copy_id,payload,status,reasons,observed_fingerprint,imported_fingerprint,inventory_item_id,applied_at,updated_at from mault_copies order by copy_id")).rows);
  const previous=await metadata();const initialConnection=(await service.status());
  const result=await service.resolveImage({copyId:"image-a"});
  assert.equal(result.imageError,null);assert.ok(result.copy.resolved?.imageUrl);assert.equal(result.copy.status,"baseline");assert.deepEqual(result.copy.reasons,[]);
  assert.equal(await metadata(),previous);assert.equal(await operational(),before);
  const nextConnection=await service.status();assert.equal(nextConnection.lastSyncAt,initialConnection.lastSyncAt);assert.deepEqual(nextConnection.config,initialConnection.config);
  const resolved=result.copy.resolved!;
  await service.verifyImage({copyId:"image-a",imageUrl:"https://assets.tcgdex.net/en/manual/high.png",confirmIdentity:true,stamp:null});
  const manual=await service.resolveImage({copyId:"image-a"});assert.equal(manual.copy.resolved?.verifiedBy,"admin");assert.equal(manual.copy.resolved?.imageUrl,"https://assets.tcgdex.net/en/manual/high.png");
  provider.breakImages(true);
  const manualFailure=await service.sample({copyIds:["image-a"],conditionConfirmed:true});assert.equal(manualFailure.canApply,false);assert.equal(manualFailure.lines[0].copy.resolved?.verifiedBy,"admin");assert.equal(manualFailure.lines[0].copy.resolved?.imageUrl,manual.copy.resolved?.imageUrl);
  await assert.rejects(applyMaultCopies(db,actor,["image-a"],{confirmHistory:true,conditionConfirmed:true}),/revision/);
  provider.breakImages(false);
  provider.copies.set("image-a",maultFixtureCopy("image-a","en","Items",{name:"Renamed manual QA",updated_at:"2026-12-09T02:00:00Z"}));
  const staleManual=await service.sample({copyIds:["image-a"],conditionConfirmed:true});assert.equal(staleManual.canApply,false);assert.equal(staleManual.lines[0].copy.resolved?.imageUrl,manual.copy.resolved?.imageUrl);assert.ok(staleManual.lines[0].reasons.some(r=>r.includes("manual")));
  await assert.rejects(applyMaultCopies(db,actor,["image-a"],{confirmHistory:true,conditionConfirmed:true}),/revision/);
  const lease=await claimMaultLease(db,actor);await assert.rejects(saveMaultCopyImage(db,actor,result.copy.copy,resolved,lease.token),/manual cambiaron/);await releaseMaultLease(db,actor,lease.token);
  provider.breakImages(true);const broken=await service.resolveImage({copyId:"image-b"});assert.ok(broken.imageError);assert.equal(broken.copy.resolved,null);assert.equal(broken.copy.status,"baseline");provider.breakImages(false);
  const lease2=await claimMaultLease(db,actor);await db.query("update mault_connections set lease_until=clock_timestamp()-interval '1 second' where business_id=$1",[actor.businessId]);await assert.rejects(saveMaultCopyImage(db,actor,broken.copy.copy,{...resolved,verifiedFingerprint:maultCopyFingerprint(broken.copy.copy)},lease2.token));await releaseMaultLease(db,actor,lease2.token);
  // A changed source is reported without staging it or resetting the reading cursor.
  provider.copies.set("image-b",maultFixtureCopy("image-b","en","Items",{collector_number:"002"}));const changed=await service.resolveImage({copyId:"image-b"});assert.match(changed.imageError||"",/datos cambiaron/i);assert.equal(changed.copy.copy.number,"001");
  let renamed=false;
  const racing=maultService(db,actor,source,{fetcher:async(target,options)=>{
    if(String(target).includes("assets.tcgdex.net")&&String(target).includes("qa-en-c")&&!renamed){renamed=true;await db.query("update mault_copies set payload=jsonb_set(payload,'{name}','\"Renamed QA\"'::jsonb) where business_id=$1 and copy_id='image-c'",[actor.businessId]);}
    return provider.fetcher(target,options);
  }});
  const raced=await racing.resolveImage({copyId:"image-c"});assert.ok(renamed);assert.equal(raced.copy.copy.name,"Renamed QA");assert.equal(raced.copy.resolved,null);assert.match(raced.imageError||"",/datos.*cambiaron/i);
  await db.query("update mault_copies set status='imported',applied_at=clock_timestamp(),imported_fingerprint=observed_fingerprint,inventory_item_id=$2 where business_id=$1 and copy_id='image-b'",[actor.businessId,item.id]);
  const count=provider.requests.length;const imported=await service.resolveImage({copyId:"image-b"});assert.ok(imported.copy.appliedAt);assert.equal(provider.requests.length,count);
  const foreign=await createIsolatedStockUser(db,{businessName:"Other images QA",displayName:"Other QA",email:"other-images@qa.test",password:"qa-images-only",requestId:crypto.randomUUID()},actor);
  await assert.rejects(maultService(db,{...actor,businessId:foreign.business.id},source,{fetcher:provider.fetcher}).resolveImage({copyId:"image-a"}),/no pertenece/);
  assert.throws(()=>maultService(db,{...actor,roles:["stock_owner"]},source),/administrador/);
  await assert.rejects(service.resolveImage({copyId:"image-a",conditionConfirmed:true}));
  assert.equal(await operational(),before);
});
