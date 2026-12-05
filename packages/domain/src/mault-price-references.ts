/** Verified catalog addresses, never a copy of provider prices or a sale-price policy. */
export type MaultReferenceLinks = {
  managed: boolean; anchorId: string; priceChartingId: string; tcgplayerProductId: string;
  tcgSubtypes: string[]; coolstuff: boolean; identity: string;
};
export const maultReferenceText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function maultCardNameKey(value:string) {
  const annotation=value.match(/\s*\[([^\]]+)\]\s*$/);
  const known=new Set(["reverse holo","reverse holofoil","holo","holofoil","poke ball","pokeball","master ball","masterball","dusk ball","duskball","normal","non holo"]);
  return maultReferenceText(annotation&&known.has(maultReferenceText(annotation[1]))?value.slice(0,annotation.index):value);
}
export function maultLanguageKey(value:string) {
  const aliases:Record<string,string>={en:"EN",english:"EN",ja:"JA",jp:"JA",japanese:"JA",ko:"KO",kr:"KO",korean:"KO",
    es:"ES",spanish:"ES",espanol:"ES",pt:"PT",portuguese:"PT",portugues:"PT",it:"IT",italian:"IT",italiano:"IT",de:"DE",german:"DE",aleman:"DE",
    fr:"FR",french:"FR",frances:"FR",id:"ID",indonesian:"ID",th:"TH",thai:"TH",chs:"CHS","zh cn":"CHS",cht:"CHT","zh tw":"CHT"};
  return aliases[maultReferenceText(value)]||value.trim().toUpperCase();
}
export function maultFinishKey(value:string) {
  const [base,...stamp]=value.split(' · '),key=maultReferenceText(base);
  const aliases:Record<string,string>={"reverse holo":"reverse","reverse holofoil":"reverse",reverse:"reverse","poke ball":"pokeball",pokeball:"pokeball",
    "master ball":"masterball",masterball:"masterball","dusk ball":"duskball",duskball:"duskball",holofoil:"holo",holo:"holo",normal:"normal","non holo":"normal"};
  return JSON.stringify([aliases[key]||key,stamp.map(maultReferenceText)]);
}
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
