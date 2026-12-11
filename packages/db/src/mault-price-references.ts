import type { PGlite } from "@electric-sql/pglite";
import { maultNumberKey, maultNumbersMatch, maultInventoryFinish, maultLanguageKey, maultFinishKey, maultCardNameKey, maultReferenceText, maultReferenceExpansion, maultReferenceIdentity, maultTcgSubtypes,
  type MaultIntakeCopy, type MaultReferenceLinks, type MaultIntakeSalePrice } from "@ultimoturno/domain";
import { linkInventoryItemPriceCharting, inventoryReferencePrice, recommendedInventorySalePriceArs, type AuthenticatedUser, type DbStockRow } from "./index.js";

type Candidate = { pricecharting_id: string; product_name: string; card_number: string; expansion_name: string;
  tcgplayer_product_id: string | null; match_status: string | null };
const finishName = (name: string) => {
  const match = name.match(/\s*\[([^\]]+)\]\s*$/);
  return { name: match ? name.slice(0,match.index).trim() : name, finish: match ? maultReferenceText(match[1]) : "" };
};
function finishMatches(name: string, finish: string) {
  const value=finishName(name).finish;
  const names:Record<string,string[]>={normal:["","normal","non holo"],holo:["","holo","holofoil"],reverse:["reverse holo","reverse holofoil"],
    pokeball:["poke ball","pokeball","reverse holo poke ball"],masterball:["master ball","masterball","reverse holo master ball"],duskball:["dusk ball","duskball"]};
  return Boolean(names[finish]?.includes(value));
}
type ReferenceTarget = { id?: string; product: { id?: string; name: string; expansion: string; number?: string };
  variant: { id?: string; language: string; condition: string; finish: string } };
/** Read-only matching also supports a prospective item before creating stock. */
export async function resolveMaultPriceReferences(db:PGlite,actor:AuthenticatedUser,copy:MaultIntakeCopy,item:ReferenceTarget) {
  const links:MaultReferenceLinks={managed:true,anchorId:"",priceChartingId:"",tcgplayerProductId:"",tcgSubtypes:[],coolstuff:false,identity:maultReferenceIdentity(item)};
  const pending=(message:string)=>({links,reasons:["Referencias pendientes: "+message]});
  // Existing human links are authoritative. Only replace a previous link made by this integration.
  const current=(await db.query<{ external_id:string }>(`select ei.external_id from external_identifiers ei join external_sources es on es.id=ei.source_id
    where ei.business_id=$1 and ei.product_id=$2 and es.name='pricecharting' order by case when ei.variant_id=$3 then 0 else 1 end,ei.id limit 1`,[actor.businessId,item.product.id||null,item.variant.id||null])).rows[0]?.external_id;
  const previous=(await db.query<{ reference_links:MaultReferenceLinks }>(`select reference_links from mault_copies where business_id=$1 and inventory_item_id=$2 and applied_at is not null order by applied_at desc limit 1`,[actor.businessId,item.id||null])).rows[0]?.reference_links;
  links.anchorId=current||"";
  if(current&&(!previous?.managed||previous.anchorId!==current)) return {links:{...links,managed:false,anchorId:current},reasons:[]};
  if(maultLanguageKey(copy.language)!==maultLanguageKey(item.variant.language)||copy.condition!==item.variant.condition.toUpperCase()
    ||maultFinishKey(maultInventoryFinish(copy))!==maultFinishKey(item.variant.finish)||!maultNumbersMatch(copy.number,item.product.number||"")
    ||maultCardNameKey(copy.name)!==maultCardNameKey(item.product.name)) {
    links.identity=""; return pending("la identidad del item fue editada después del ingreso; requiere revisión manual.");
  }
  if(copy.language!=="EN") return pending("el catálogo no acredita el idioma exacto; no se usa una cotización inglesa como si fuera local.");
  if(copy.stamp) return pending("la estampa requiere un vínculo de catálogo confirmado manualmente.");
  const rows=(await db.query<Candidate>(`select p.pricecharting_id,p.product_name,p.card_number,p.expansion_name,c.tcgplayer_product_id,c.match_status
    from pricecharting_cache_entries p left join card_index_entries c on c.pricecharting_id=p.pricecharting_id
    where p.language_group='english' and regexp_replace(regexp_replace(p.normalized_expansion,'^pokemon ',''),'^(me|sv|swsh|sm|xy|bw) ','')=$1
    and regexp_replace(lower(split_part(p.card_number,'/',1)),'^0+(?=[0-9])','')=$2`,
    [maultReferenceExpansion(item.product.expansion),maultNumberKey(copy.number).split('/')[0].toLowerCase()])).rows
    .filter(row=>maultCardNameKey(finishName(row.product_name).name)===maultCardNameKey(item.product.name)
      && maultReferenceExpansion(row.expansion_name)===maultReferenceExpansion(item.product.expansion)
      && maultNumberKey(row.card_number).split('/')[0]===maultNumberKey(copy.number).split('/')[0]
      && (!row.card_number.includes('/')||!copy.number.includes('/')||maultNumberKey(row.card_number)===maultNumberKey(copy.number))
      && finishMatches(row.product_name,copy.finish || ""));
  const real=rows.filter(r=>!r.pricecharting_id.startsWith('tcgcsv-'));
  const choices=real.length?real:rows;
  if(choices.length!==1) return pending(choices.length?"hay varias impresiones coincidentes en el catálogo.":"falta una impresión exacta en el catálogo.");
  const selected=choices[0];
  links.anchorId=selected.pricecharting_id;
  links.priceChartingId=selected.pricecharting_id.startsWith('tcgcsv-')?"":selected.pricecharting_id;
  const tcg=selected.tcgplayer_product_id || selected.pricecharting_id.match(/^tcgcsv-([0-9]+)$/)?.[1] || "";
  if(tcg&&(/^tcgcsv-/.test(selected.pricecharting_id)||["matched","manual"].includes(selected.match_status||""))
    && (!copy.tcgplayerProductId||String(copy.tcgplayerProductId)===tcg)) links.tcgplayerProductId=tcg;
  links.tcgSubtypes=maultTcgSubtypes(copy.finish || ""); links.coolstuff=true;
  const reasons:string[]=[];
  if(!links.priceChartingId) reasons.push("Referencia PriceCharting pendiente: todavía no hay una impresión propia vinculada.");
  const pc=(await db.query<{loose_price_usd:number|null}>("select loose_price_usd from pricecharting_cache_entries where pricecharting_id=$1",[links.priceChartingId])).rows[0];
  if(links.priceChartingId&&!(Number(pc?.loose_price_usd)>0)) reasons.push("Referencia PriceCharting pendiente: falta cotización.");
  const prices=(await db.query<{sub_type_name:string;market_price_usd:number|null}>("select sub_type_name,market_price_usd from tcgplayer_price_cache_entries where tcgplayer_product_id=$1",[links.tcgplayerProductId])).rows;
  if(!prices.some(p=>links.tcgSubtypes.includes(maultReferenceText(p.sub_type_name))&&Number(p.market_price_usd)>0)) reasons.push("Referencia TCGplayer pendiente: falta vínculo o precio del acabado exacto.");
  const cs=(await db.query<{price_usd:number|null}>("select price_usd from coolstuff_price_cache where pricecharting_id=$1 and lower(condition)=lower($2) and lower(finish)=lower($3) and status='matched'",[links.anchorId,copy.condition,item.variant.finish])).rows[0];
  if(!(Number(cs?.price_usd)>0)) reasons.push("Referencia CoolStuff pendiente: el recolector existente debe completar esta condición y acabado.");
  return {links,reasons};
}

export async function associateMaultPriceReferences(db:PGlite,actor:AuthenticatedUser,copy:MaultIntakeCopy,item:DbStockRow) {
  await db.query("select id from card_products where id=$1 and business_id=$2 for update",[item.product.id,actor.businessId]);
  const result = await resolveMaultPriceReferences(db,actor,copy,item);
  if(result.links.managed && result.links.anchorId && item.priceReferences.priceCharting.priceChartingId!==result.links.anchorId)
    await linkInventoryItemPriceCharting(db,item.id,result.links.anchorId,actor);
  return result;
}

/** Uses the same source priority and rounding as the existing UT price repair.
 * Only exact automatically accredited references (or human links) participate. */
export async function quoteMaultSalePrice(db:PGlite,links:MaultReferenceLinks,item:DbStockRow|undefined,
  tags:string,condition:string,finish:string,rate:number):Promise<MaultIntakeSalePrice|null> {
  let reference:ReturnType<typeof inventoryReferencePrice>;
  if(!links.managed && item) reference=inventoryReferencePrice({...item,tags});
  else {
    const pc=(await db.query<{loose_price_usd:number|null}>("select loose_price_usd from pricecharting_cache_entries where pricecharting_id=$1",[links.priceChartingId])).rows[0];
    const tcg=(await db.query<{sub_type_name:string;market_price_usd:number|null;low_price_usd:number|null;mid_price_usd:number|null;high_price_usd:number|null;direct_low_price_usd:number|null}>(
      `select * from tcgplayer_price_cache_entries where tcgplayer_product_id=$1 order by
       case when lower(sub_type_name)='unlimited' then 0 when lower(sub_type_name)='normal' then 1 else 2 end,
       market_price_usd desc nulls last,sub_type_name`,[links.tcgplayerProductId])).rows
      .find(row=>links.tcgSubtypes.includes(maultReferenceText(row.sub_type_name)));
    const cs=links.coolstuff?(await db.query<{price_usd:number|null}>("select price_usd from coolstuff_price_cache where pricecharting_id=$1 and lower(condition)=lower($2) and lower(finish)=lower($3) and status='matched'",[links.anchorId,condition,finish])).rows[0]:null;
    reference=inventoryReferencePrice({tags,priceReferences:{sale:{ars:0,usd:null},
      priceCharting:{usd:pc?.loose_price_usd??null,priceChartingId:links.priceChartingId,url:""},
      coolstuff:{usd:cs?.price_usd??null,url:""},tcgplayer:{usd:tcg?.market_price_usd??null,productId:links.tcgplayerProductId,url:"",subTypeName:tcg?.sub_type_name||"",
        marketPriceUsd:tcg?.market_price_usd??null,lowPriceUsd:tcg?.low_price_usd??null,midPriceUsd:tcg?.mid_price_usd??null,
        highPriceUsd:tcg?.high_price_usd??null,directLowPriceUsd:tcg?.direct_low_price_usd??null}}});
  }
  if(!reference || !Number.isFinite(reference.usd) || reference.usd<=0 || !Number.isFinite(rate) || rate<=0) return null;
  const priceArs=recommendedInventorySalePriceArs(reference.usd,rate);
  if(!Number.isSafeInteger(priceArs)) return null;
  return {source:reference.source,referenceUsd:reference.usd,exchangeRateArs:rate,priceArs,priceUsd:Math.round(priceArs/rate*100)/100};
}

/** Enforces exact provider identity only for automatically managed Mault references. */
export function guardMaultPriceReferences(item:DbStockRow,policy:unknown) {
  const links=policy as MaultReferenceLinks|null;
  if(!links?.managed) return item;
  const refs=item.priceReferences;
  const sameIdentity=links.identity===maultReferenceIdentity(item);
  if(refs.priceCharting.priceChartingId&&refs.priceCharting.priceChartingId!==links.anchorId) return item;
  if(!sameIdentity||refs.priceCharting.priceChartingId!==links.priceChartingId) refs.priceCharting={usd:null,priceChartingId:"",url:""};
  if(!sameIdentity||refs.tcgplayer.productId!==links.tcgplayerProductId||!links.tcgSubtypes?.includes(maultReferenceText(refs.tcgplayer.subTypeName))) {
    const id=sameIdentity?links.tcgplayerProductId:"";
    refs.tcgplayer={usd:null,productId:id||"",url:id?`https://www.tcgplayer.com/product/${id}`:"",subTypeName:"",lowPriceUsd:null,midPriceUsd:null,highPriceUsd:null,marketPriceUsd:null,directLowPriceUsd:null};
  }
  if(!sameIdentity||!links.coolstuff) refs.coolstuff={usd:null,url:""};
  return item;
}
