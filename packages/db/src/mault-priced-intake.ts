import crypto from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { maultCategoryTags, maultInventoryFinish, maultResolvedImageMatches, maultNumberKey, maultReferenceExpansion,
  maultCardNameKey, maultLanguageKey, maultFinishKey, maultCopyFingerprint,
  type MaultPricedIntakePreview, type MaultPricedIntakeApplyInput, type MaultPricedIntakeReceipt,
  type MaultIntakeSalePrice, type MaultReferenceLinks, type MaultCopyView } from "@ultimoturno/domain";
import { inventoryTransaction, listStockForBusiness, addInventoryStock, upsertInventoryItem,
  type AuthenticatedUser, type DbStockRow } from "./index.js";
import { getMaultConnection, requireMaultAdmin, listMaultCopies, matchesMaultStock, maultPolicyReasons } from "./mault-intake.js";
import { resolveMaultPriceReferences, quoteMaultSalePrice, associateMaultPriceReferences } from "./mault-price-references.js";

function fail(message:string,statusCode=409):never { throw Object.assign(new Error(message),{statusCode}); }
const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==="object"
  ?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
const digest=(value:unknown)=>crypto.createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function inputIds(ids:string[]) {
  if(!Array.isArray(ids)||!ids.length||ids.length>3||new Set(ids).size!==ids.length
    ||ids.some(id=>typeof id!=="string"||!id||id.length>200)) fail("Esta prueba admite entre una y tres copias nuevas distintas.",400);
}
function applyInput(input:MaultPricedIntakeApplyInput) {
  if(!input||Object.keys(input).some(k=>!["previewId","snapshotHash","requestId"].includes(k))
    ||!uuid.test(input.previewId)||!uuid.test(input.requestId)||!/^[a-f0-9]{64}$/.test(input.snapshotHash)) fail("Solicitud de ingreso inválida.",400);
}
type Stored={actorId:string;preview:MaultPricedIntakePreview};
async function stored(db:PGlite,actor:AuthenticatedUser,key:string,action:string) {
  const row=(await db.query<{action:string;request_hash:string;response_payload:unknown}>(
    "select action,request_hash,response_payload from idempotency_keys where business_id=$1 and key=$2",[actor.businessId,key])).rows[0];
  if(row&&row.action!==action) fail("El identificador ya se usó en otra operación.");
  return row;
}
async function save(db:PGlite,actor:AuthenticatedUser,key:string,action:string,hash:string,payload:unknown) {
  await db.query("insert into idempotency_keys(business_id,key,action,request_hash,response_payload) values($1,$2,$3,$4,$5::jsonb)",
    [actor.businessId,key,action,hash,JSON.stringify(payload)]);
}
export async function getMaultPricedReceipt(db:PGlite,actor:AuthenticatedUser,input:MaultPricedIntakeApplyInput) {
  requireMaultAdmin(actor);applyInput(input);
  const previous=await stored(db,actor,`mault-priced-apply:${input.requestId}`,"mault-priced-apply");
  if(!previous)return null;
  if(previous.request_hash!==digest({actorId:actor.id,input})) fail("La solicitud ya se usó con otros datos.");
  return previous.response_payload as MaultPricedIntakeReceipt;
}
async function previewRecord(db:PGlite,actor:AuthenticatedUser,previewId:string,hash:string) {
  const record=await stored(db,actor,`mault-priced-preview:${previewId}`,"mault-priced-preview");
  const data=record?.response_payload as Stored|undefined;
  if(!data||data.actorId!==actor.id||data.preview.snapshotHash!==hash) fail("La revisión no corresponde a esta sesión.");
  if(Date.parse(data.preview.expiresAt)<=Date.now()) fail("La revisión venció. Volvé a importar para actualizarla.");
  if(!data.preview.canApply) fail("El lote tiene datos o precios pendientes. No se cargó stock.");
  return data.preview;
}
export async function getMaultPricedPreviewIds(db:PGlite,actor:AuthenticatedUser,input:MaultPricedIntakeApplyInput) {
  requireMaultAdmin(actor);applyInput(input);
  return (await previewRecord(db,actor,input.previewId,input.snapshotHash)).lines.map(line=>line.copyId);
}
async function connection(db:PGlite,actor:AuthenticatedUser,token:string) {
  const current=await getMaultConnection(db,actor);
  if(!current.config.enabled||current.config.autoImport||!current.config.requireReviewed||!current.config.acceptRecordedCondition)
    fail("Usá la aprobación y condición de Mault, con la importación automática apagada.");
  if(!current.baseline_complete||current.next_page) fail("Primero completá la lectura de Mault.");
  const lease=(await db.query("select business_id from mault_connections where business_id=$1 and lease_token=$2 and lease_until>clock_timestamp()",[actor.businessId,token])).rows[0];
  if(!lease)fail("La conexión cambió o venció. Volvé a importar.");
  return current;
}
type Group={key:string;rows:MaultCopyView[];item:DbStockRow|undefined;tags:string;links:MaultReferenceLinks;
  price:MaultIntakeSalePrice|null;reasons:string[];priceState:unknown;number:string};
async function state(db:PGlite,actor:AuthenticatedUser,ids:string[],rate:number,token:string) {
  const current=await connection(db,actor,token);
  const rows=(await listMaultCopies(db,actor,{ids})).copies.sort((a,b)=>a.copyId.localeCompare(b.copyId));
  if(rows.length!==ids.length)fail("Una copia ya no está disponible en este negocio.",404);
  const stock=await listStockForBusiness(db,actor.businessId),groups:Group[]=[];
  const lines:MaultPricedIntakePreview["lines"]=[];
  for(const row of rows) {
    const copy=row.copy,asset=row.resolved||{name:copy.name,expansion:copy.setName||copy.setCode};
    const reasons=[...maultPolicyReasons(copy,current.config),...row.reasons];
    if(row.appliedAt)reasons.push("Esta copia ya fue ingresada.");
    if(row.status==="baseline")reasons.push("Esta copia es histórica; este botón solo carga escaneos nuevos.");
    if(!copy.reviewed||copy.needsReview)reasons.push("Aprobá esta carta en Mault.");
    if(!maultResolvedImageMatches(copy,row.resolved))reasons.push("No se pudo acreditar la imagen de esta edición e idioma.");
    const matches=stock.items.filter(item=>matchesMaultStock(copy,asset,item));
    if(matches.length>1)reasons.push("Hay varias fichas para esta carta y ubicación. Revisá la coincidencia.");
    const item=matches.length===1?matches[0]:undefined;
    if(item&&!item.active)reasons.push("La ficha está desactivada. Revisala antes de cargar stock.");
    const key=item?.id||JSON.stringify([maultCardNameKey(asset.name),maultReferenceExpansion(asset.expansion),maultNumberKey(copy.number).split('/')[0],
      maultLanguageKey(copy.language),copy.condition,maultFinishKey(maultInventoryFinish(copy)),(copy.location?.name||"").trim().toLowerCase()]);
    let group=groups.find(g=>g.key===key);
    if(!group) {
      const priceState=item?(await db.query("select * from current_prices where business_id=$1 and inventory_item_id=$2",[actor.businessId,item.id])).rows[0]||null:null;
      group={key,rows:[],item,tags:item?.tags||"",links:{managed:true,anchorId:"",priceChartingId:"",tcgplayerProductId:"",tcgSubtypes:[],coolstuff:false,identity:""},price:null,reasons:[],priceState,number:copy.number};
      groups.push(group);
    }
    group.rows.push(row);group.reasons.push(...reasons);
    if(copy.number.includes('/')) {
      if(group.number.includes('/')&&maultNumberKey(group.number)!==maultNumberKey(copy.number))group.reasons.push("Los números completos de estas copias no coinciden.");
      group.number=copy.number;
    }
    group.tags=maultCategoryTags(copy,actor.businessId,current.config.collections.map(c=>({businessId:actor.businessId,sourceKind:"collection" as const,sourceId:c.id,tags:c.tags})),group.tags).join(", ");
  }
  for(const group of groups.sort((a,b)=>a.key.localeCompare(b.key))) {
    const first=group.rows[0],copy=first.copy,asset=first.resolved||{name:copy.name,expansion:copy.setName||copy.setCode},item=group.item;
    const target=item||{product:{name:asset.name,expansion:asset.expansion,number:group.number},variant:{language:copy.language,condition:copy.condition,finish:maultInventoryFinish(copy)}};
    for(const row of group.rows) {
      const resolved=await resolveMaultPriceReferences(db,actor,row.copy,target);
      if(row!==first&&digest(group.links)!==digest(resolved.links))group.reasons.push("Las copias no acreditan la misma referencia de catálogo.");
      group.links=resolved.links;
    }
    group.price=await quoteMaultSalePrice(db,group.links,item,group.tags,copy.condition,target.variant.finish,rate);
    if(!group.price)group.reasons.push("Falta una cotización válida de UT para esta edición, idioma y acabado. Actualizá sus referencias de precio y volvé a importar.");
    group.reasons=[...new Set(group.reasons)];
    group.rows.forEach((row,index)=>lines.push({copyId:row.copyId,fingerprint:maultCopyFingerprint(row.copy),name:asset.name,expansion:asset.expansion,
      number:row.copy.number,language:row.copy.language,condition:row.copy.condition,finish:maultInventoryFinish(row.copy),inventoryItemId:item?.id||null,
      action:group.reasons.length?"blocked":item?"increase":"create",quantityBefore:(item?.quantityOnHand||0)+index,
      quantityAfter:(item?.quantityOnHand||0)+index+(group.reasons.length?0:1),salePrice:group.price,reasons:group.reasons}));
  }
  const hash=digest({config:current.config,version:current.version,rows,groups,rate});
  return {hash,groups,lines};
}

export async function previewMaultPricedIntake(db:PGlite,actor:AuthenticatedUser,ids:string[],rate:number,token:string):Promise<MaultPricedIntakePreview> {
  requireMaultAdmin(actor);inputIds(ids);
  if(!Number.isFinite(rate)||rate<=0)fail("No hay un tipo de cambio válido de UT.");
  return inventoryTransaction(db,async tx=>{
    await tx.exec("set transaction isolation level repeatable read");
    // Same first lock as apply, so its exclusive receipt lock cannot sit
    // between this snapshot's inventory reads and final preview INSERT.
    await tx.exec("lock table idempotency_keys in row exclusive mode");
    const current=await state(tx,actor,ids,rate,token);
    const preview:MaultPricedIntakePreview={previewId:crypto.randomUUID(),generatedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+10*60000).toISOString(),
      snapshotHash:current.hash,canApply:current.lines.every(line=>!line.reasons.length),lines:current.lines};
    await save(tx,actor,`mault-priced-preview:${preview.previewId}`,"mault-priced-preview",current.hash,{actorId:actor.id,preview});
    return preview;
  });
}

export async function applyMaultPricedIntake(db:PGlite,actor:AuthenticatedUser,input:MaultPricedIntakeApplyInput,rate:number,token:string):Promise<MaultPricedIntakeReceipt> {
  requireMaultAdmin(actor);applyInput(input);
  return inventoryTransaction(db,async tx=>{
    // No network within these short locks. Legacy intake writes absolute
    // quantities after reading: block those reads too, as in available reset.
    await tx.exec("set local lock_timeout='1500ms'");
    await tx.exec(`lock table idempotency_keys,inventory_items,mault_connections,mault_copies,card_products,card_variants,current_prices,
      stock_read_snapshots,external_identifiers,external_sources,pricecharting_cache_entries,card_index_entries,tcgplayer_price_cache_entries,coolstuff_price_cache in access exclusive mode`);
    const previous=await getMaultPricedReceipt(tx,actor,input);if(previous)return previous;
    const preview=await previewRecord(tx,actor,input.previewId,input.snapshotHash),ids=preview.lines.map(line=>line.copyId);
    await connection(tx,actor,token);
    const copies=(await listMaultCopies(tx,actor,{ids})).copies;
    const imported=copies.filter(row=>row.appliedAt);
    if(imported.length) {
      const changedReceipt=(await tx.query(`select copy_id from mault_copies where business_id=$1 and copy_id=any($2::text[])
        and applied_at is not null and imported_fingerprint is distinct from observed_fingerprint`,[actor.businessId,ids])).rows.length>0;
      if(imported.length!==ids.length||imported.some(row=>preview.lines.find(line=>line.copyId===row.copyId)?.fingerprint!==maultCopyFingerprint(row.copy)))
        fail("El lote cambió desde la revisión. Volvé a importar para actualizarlo.");
      if(changedReceipt)fail("Una copia ingresada cambió de identidad. Revisá su registro antes de continuar.");
      const receipt:MaultPricedIntakeReceipt={requestId:input.requestId,previewId:input.previewId,imported:0,repeated:ids.length,pricedItems:[]};
      await save(tx,actor,`mault-priced-apply:${input.requestId}`,"mault-priced-apply",digest({actorId:actor.id,input}),receipt);return receipt;
    }
    const current=await state(tx,actor,ids,rate,token);
    if(current.hash!==input.snapshotHash||current.lines.some(line=>line.reasons.length))fail("Los datos, precios o el tipo de cambio cambiaron. Volvé a importar para actualizar el lote.");
    const pricedItems:MaultPricedIntakeReceipt["pricedItems"]=[];
    for(const group of current.groups) {
      const row=group.rows[0],copy=row.copy,asset=row.resolved!,existing=group.item,price=group.price!;
      const fields={name:existing?.product.name||asset.name,expansion:existing?.product.expansion||asset.expansion,number:existing?.product.number||group.number,
        language:existing?.variant.language||copy.language,condition:copy.condition,finish:existing?.variant.finish||maultInventoryFinish(copy),quantityOnHand:group.rows.length,
        priceArs:price.priceArs,priceUsd:price.priceUsd,imageUrl:existing?.product.imageUrl?undefined:asset.imageUrl,
        location:existing?.location||copy.location?.name||"",tags:group.tags,stockMovementReferenceType:"mault",stockMovementNote:"Ingreso confirmado en Mault con precio UT"};
      const item=existing?await addInventoryStock(tx,fields,actor):await upsertInventoryItem(tx,{...fields,sku:`INTAKE-${crypto.randomUUID()}`},actor);
      if(existing&&item.id!==existing.id)fail("La coincidencia de inventario cambió durante la carga.");
      if(maultFinishKey(item.variant.finish)!==maultFinishKey(maultInventoryFinish(copy)))fail("El nombre y acabado de la carta no coinciden.");
      const references=await associateMaultPriceReferences(tx,actor,copy,item);
      if(digest(references.links)!==digest(group.links))fail("La referencia de precio cambió durante la carga.");
      await tx.query("update current_prices set manual_override=false where business_id=$1 and inventory_item_id=$2",[actor.businessId,item.id]);
      for(const source of group.rows) {
        await tx.query(`update mault_copies set status='imported',imported_fingerprint=observed_fingerprint,inventory_item_id=$3,applied_at=clock_timestamp(),
          reasons=$4::jsonb,reference_links=$5::jsonb,updated_at=clock_timestamp() where business_id=$1 and copy_id=$2`,
          [actor.businessId,source.copyId,item.id,JSON.stringify(references.reasons),JSON.stringify(references.links)]);
      }
      await tx.query(`insert into audit_log(id,business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
        values($1,$2,$3,'mault.priced_import','inventory_item',$4,$5::jsonb,$6::jsonb)`,[crypto.randomUUID(),actor.businessId,actor.id,item.id,
        JSON.stringify({price:group.priceState,quantity:existing?.quantityOnHand||0}),JSON.stringify({requestId:input.requestId,copyIds:group.rows.map(r=>r.copyId),salePrice:price,quantityAdded:group.rows.length,priceReferences:references.links})]);
      pricedItems.push({inventoryItemId:item.id,quantityAdded:group.rows.length,salePrice:price});
    }
    const receipt:MaultPricedIntakeReceipt={requestId:input.requestId,previewId:input.previewId,imported:ids.length,repeated:0,pricedItems};
    await save(tx,actor,`mault-priced-apply:${input.requestId}`,"mault-priced-apply",digest({actorId:actor.id,input}),receipt);
    await tx.query("update stock_read_snapshots set refreshed_at='1970-01-01',refresh_started_at=null where business_id=$1",[actor.businessId]);
    return receipt;
  }).catch(error=>{if(["55P03","40P01"].includes(error?.code))fail("El inventario está ocupado. Volvé a intentar.");throw error;});
}
