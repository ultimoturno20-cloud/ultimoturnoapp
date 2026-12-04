import type { PGlite } from "@electric-sql/pglite";
import { formatClaimLabelCard, normalizeClaimBuyerKey, type PackageLabelsDocument } from "@ultimoturno/domain";
import type { AuthenticatedUser } from "./index.js";

// One read-only statement: all pending reservations, regardless of board/search.
// Never invokes order expiry, stock synchronization or board initialization.
export async function getPendingOrderLabels(db: PGlite, actor: AuthenticatedUser): Promise<PackageLabelsDocument> {
  if (!actor.roles?.includes("admin")) throw Object.assign(new Error("Se requiere rol administrador."), { statusCode: 403 });
  const result = await db.query<Record<string, unknown>>(`
    select s.id, s.customer_name, s.total_ars, s.total_usd,
      si.id as line_id, si.quantity, si.unit_price_ars, si.unit_price_usd,
      si.line_total_ars, si.line_total_usd, si.price_currency, si.display_name,
      coalesce(nullif(p.name, ''), nullif(cc.product_name, ''), nullif(pc.product_name, ''), nullif(si.display_name, ''), 'Carta sin nombre') as product_name,
      coalesce(nullif(p.expansion, ''), nullif(cc.expansion_name, ''), nullif(cf.expansion_name, ''), nullif(pc.expansion_name, ''), '') as expansion_name,
      coalesce(nullif(p.card_number, ''), nullif(cc.card_number, ''), nullif(pc.card_number, ''), '') as card_number
    from sales s
    left join sale_items si on si.sale_id = s.id and si.business_id = s.business_id
    left join inventory_items ii on ii.id = si.inventory_item_id and ii.business_id = s.business_id
    left join card_products p on p.id = ii.product_id and p.business_id = s.business_id
    left join claim_cards cc on cc.id::text = split_part(si.source_reference, ':', 3)
      and si.source_reference like 'claim:%' and cc.business_id = s.business_id
    left join claim_frees cf on cf.id::text = split_part(si.source_reference, ':', 4)
      and split_part(si.source_reference, ':', 3) = 'free' and cf.business_id = s.business_id
    left join pricecharting_cache_entries pc on si.sku_snapshot like 'PKM-PC-%'
      and pc.pricecharting_id = substring(si.sku_snapshot from 8)
    where s.business_id = $1 and s.sale_type = 'reservation' and s.status = 'pending'
    order by lower(s.customer_name), s.created_at, s.id, si.id
  `, [actor.businessId]);
  const buyers = new Map<string, PackageLabelsDocument["buyers"][number]>();
  const seenOrders = new Set<string>();
  for (const row of result.rows) {
    const id = String(row.id);
    const name = String(row.customer_name || "").trim().replace(/\s+/g, " ");
    // Blank names cannot identify a buyer: keep those orders separate.
    const key = name ? "buyer:" + normalizeClaimBuyerKey(name) : "order:" + id;
    const buyer = buyers.get(key) ?? { buyer: name || "Sin nombre", units: 0, totalArs: 0, totalUsd: 0, lines: [] };
    // The join repeats the order total for every line. Add it exactly once.
    if (!seenOrders.has(id)) {
      buyer.totalArs = (Math.round(buyer.totalArs * 100) + Math.round(Number(row.total_ars || 0) * 100)) / 100;
      buyer.totalUsd = (Math.round(buyer.totalUsd * 100) + Math.round(Number(row.total_usd || 0) * 100)) / 100;
      seenOrders.add(id);
    }
    if (row.line_id) {
      const free = row.price_currency === "FREE";
      const name = free ? String(row.display_name || row.product_name).replace(/^FREE - /, "") : String(row.product_name);
      buyer.lines.push({ name: formatClaimLabelCard(name, String(row.expansion_name || ""), String(row.card_number || "")),
        quantity: Number(row.quantity), unitPriceArs: Number(row.unit_price_ars || 0), unitPriceUsd: Number(row.unit_price_usd || 0),
        totalArs: Number(row.line_total_ars || 0), totalUsd: Number(row.line_total_usd || 0), free });
      buyer.units += Number(row.quantity);
    }
    buyers.set(key, buyer);
  }
  return { title: "Etiquetas de órdenes pendientes", buyers: [...buyers.values()] };
}
