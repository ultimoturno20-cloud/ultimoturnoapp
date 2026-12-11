import assert from "node:assert/strict";
import crypto from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { createOperationalDatabase,getDefaultOperationalUser,addInventoryStock,createSale,replacePriceChartingCache,
  claimMaultLease,releaseMaultLease,applyMaultPricedIntake,previewMaultPricedIntake } from "../packages/db/dist/index.js";
import { maultService } from "../apps/api/src/mault-integration.js";
import { maultFixtureConfig,maultFixtureCopy,maultFixtureProvider } from "../apps/api/src/mault-test-fixtures.js";

// Not part of the local glob: only the isolated CI PostgreSQL service is valid.
test("PostgreSQL priced Mault intake serializes legacy reads, stale quotes and receipt preparation without lost stock",{timeout:30000},async()=>{
  const raw=process.env.RESET_TEST_POSTGRES_URL;assert.ok(raw,"Disposable CI database required");
  const url=new URL(raw);assert.ok(["localhost","127.0.0.1"].includes(url.hostname));assert.equal(url.pathname,"/reset_qa");assert.equal(url.username,"reset_qa");
  const connect=async(name:string)=>{const target=new URL(url);target.searchParams.set("application_name",name);return createOperationalDatabase({driver:"postgres",databaseUrl:target.toString(),poolMax:1});};
  const db=await connect("priced-qa-import"),writer=await connect("priced-qa-writer"),monitor=await connect("priced-qa-monitor");
  const releases:Array<()=>void>=[];
  function pauseRead(connection:PGlite) {
    let entered!:()=>void,release!:()=>void;const ready=new Promise<void>(r=>{entered=r;}),resume=new Promise<void>(r=>{release=r;});releases.push(release);
    const original=connection.transaction.bind(connection);
    connection.transaction=(async(work:(tx:PGlite)=>Promise<unknown>)=>original(async tx=>{
      const query=tx.query.bind(tx);let paused=false;
      tx.query=(async(sql:string,params?:unknown[])=>{const result=await query(sql,params);
        if(!paused&&sql.includes("from inventory_items")){paused=true;entered();await resume;}return result;
      }) as typeof tx.query;return work(tx as unknown as PGlite);
    })) as typeof connection.transaction;
    return {ready,release,restore:()=>{connection.transaction=original;}};
  }
  async function blocked(name:string,mode:string) {
    const until=Date.now()+1200;
    do {if((await monitor.query(`select 1 from pg_locks l join pg_stat_activity a on a.pid=l.pid where a.application_name=$1 and l.mode=$2 and not l.granted`,[name,mode])).rows.length)return;
      await delay(10);
    }while(Date.now()<until);assert.fail(`Expected blocked ${mode} in ${name}`);
  }
  try {
    const actor={...await getDefaultOperationalUser(db),roles:["admin"]},provider=maultFixtureProvider();
    const service=maultService(db,actor,{baseUrl:"https://mault.test/api",apiKey:"mv_fixture_only"},{fetcher:provider.fetcher,exchangeRate:async()=>1234});
    await service.configure({version:1,config:{...maultFixtureConfig(),autoImport:false,newItemPriceArs:null}});await service.run(true);
    await replacePriceChartingCache(db,{category:"pokemon",sourceHash:crypto.randomUUID(),rowsReceived:1,rowsSkipped:0,pruneMissing:false,rows:[{
      priceChartingId:"qa-concurrent-priced",canonicalUrl:"https://www.pricecharting.com/game/pokemon-qa/priced",sourceUrl:"https://www.pricecharting.com",
      productName:"QA Concurrent Priced",normalizedName:"qa concurrent priced",expansionName:"QA Expansion",normalizedExpansion:"qa expansion",cardNumber:"1",
      loosePriceUsd:2,imageUrl:"",languageGroup:"english",searchKey:"qa concurrent priced"}]});
    const card={name:"QA Concurrent Priced",expansion:"QA Expansion",number:"001",language:"EN",condition:"NM",finish:"normal",location:"Caja QA",priceArs:900};
    const item=await addInventoryStock(db,{...card,quantityOnHand:7},actor);
    await createSale(db,{customerName:"Concurrent priced synthetic",saleType:"reservation",channel:"claim",lines:[{inventoryItemId:item.id,quantity:2,unitPriceArs:900}]},actor);
    const source=(id:string)=>provider.copies.set(id,maultFixtureCopy(id,"en","Items",{name:card.name,card_id:"qa-concurrent-priced"}));
    source("priced-a");await service.run(true);
    const preview=await service.pricedPreview({copyIds:["priced-a"]});assert.equal(preview.canApply,true);
    const body=(p:typeof preview)=>({previewId:p.previewId,snapshotHash:p.snapshotHash,requestId:crypto.randomUUID()});
    const old=pauseRead(writer),intake=addInventoryStock(writer,{...card,quantityOnHand:1},actor,{preserveExistingPrice:true});await old.ready;
    const applying=service.pricedApply(body(preview)).then(value=>({value,error:null}),error=>({value:null,error}));
    await blocked("priced-qa-import","AccessExclusiveLock");old.release();await intake;old.restore();
    assert.match(String((await applying).error?.message),/cambiaron/);
    const quantities=async()=>(await monitor.query("select quantity_on_hand,quantity_reserved from inventory_items where id=$1",[item.id])).rows[0];
    assert.deepEqual(await quantities(),{quantity_on_hand:8,quantity_reserved:2});
    const fresh=await service.pricedPreview({copyIds:["priced-a"]}),during=pauseRead(db),commit=service.pricedApply(body(fresh));await during.ready;
    const following=addInventoryStock(writer,{...card,quantityOnHand:1},actor,{preserveExistingPrice:true});
    await blocked("priced-qa-writer","AccessShareLock");during.release();await commit;during.restore();await following;
    assert.deepEqual(await quantities(),{quantity_on_hand:10,quantity_reserved:2});
    assert.equal(Number((await monitor.query<{price_ars:number}>("select price_ars from current_prices where inventory_item_id=$1",[item.id])).rows[0].price_ars),2500);
    source("priced-b");await service.run(true);const next=await service.pricedPreview({copyIds:["priced-b"]});
    const hold=pauseRead(writer),waiting=addInventoryStock(writer,{...card,quantityOnHand:1},actor,{preserveExistingPrice:true});await hold.ready;
    await assert.rejects(service.pricedApply(body(next)),/inventario está ocupado/);hold.release();await waiting;hold.restore();
    assert.deepEqual(await quantities(),{quantity_on_hand:11,quantity_reserved:2});
    // A preview pauses after reading inventory while another transaction tries
    // to apply an earlier preview: receipt-table lock order must not deadlock.
    const latest=await service.pricedPreview({copyIds:["priced-b"]}),lease=await claimMaultLease(db,actor),preparing=pauseRead(db);
    const previewing=previewMaultPricedIntake(db,actor,["priced-b"],1234,lease.token);await preparing.ready;
    const concurrent=applyMaultPricedIntake(writer,actor,body(latest),1234,lease.token);
    await blocked("priced-qa-writer","AccessExclusiveLock");preparing.release();await previewing;preparing.restore();assert.equal((await concurrent).imported,1);
    await releaseMaultLease(db,actor,lease.token);assert.deepEqual(await quantities(),{quantity_on_hand:12,quantity_reserved:2});
    assert.equal((await monitor.query("select id from audit_log where action='mault.priced_import'")).rows.length,2);
  }finally{releases.forEach(release=>release());await Promise.allSettled([db.close(),writer.close(),monitor.close()]);}
});
