/** Verified catalog addresses, never a copy of provider prices or a sale-price policy. */
export type MaultReferenceLinks = {
  managed: boolean; anchorId: string; priceChartingId: string; tcgplayerProductId: string;
  tcgSubtypes: string[]; coolstuff: boolean; identity: string;
};
export const maultReferenceText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const maultReferenceExpansion = (value: string) => maultReferenceText(value).replace(/^pokemon /, "")
  .replace(/^(me|sv|swsh|sm|xy|bw) /, "");
export function maultReferenceIdentity(item: { product: { name: string; expansion: string; number?: string }; variant: { language: string; condition: string; finish: string } }) {
  return JSON.stringify([item.product.name,item.product.expansion,item.product.number || "",item.variant.language,item.variant.condition,item.variant.finish]);
}
export function maultTcgSubtypes(finish: string) {
  const types: Record<string,string[]> = { normal: ["normal","unlimited"], holo: ["holofoil","holo","unlimited holofoil"],
    reverse: ["reverse holofoil","reverse holo"], pokeball: ["poke ball holofoil","reverse holo poke ball"],
    masterball: ["master ball holofoil","reverse holo master ball"], duskball: ["dusk ball holofoil","reverse holo dusk ball"] };
  return types[finish] || [];
}
