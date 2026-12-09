import assert from "node:assert/strict";
import { test } from "node:test";
import { maultSource, verifyMaultImage, resolveMaultImage } from "./mault-source.js";
import { normalizeMaultCopy } from "@ultimoturno/domain";

test("Mault pagination rebases the hosted alias without leaking credentials or changing filters", async () => {
  const requests: string[] = [];
  const since = "2026-11-20T00:00:00.000Z";
  let next = `https://mault.test/v1/cards?limit=200&since=${encodeURIComponent(since)}&cursor=second`;
  const fetcher: typeof fetch = async (url, options) => {
    requests.push(String(url));
    assert.equal(options?.redirect, "error");
    assert.equal((options?.headers as Record<string,string>)["X-API-Key"], "mv_fixture_only");
    return new Response(JSON.stringify({ object: "list", data: [], has_more: true, next_page: next, next_since: since }), { headers: { "content-type": "application/json" } });
  };
  const source = maultSource({ baseUrl: "https://mault.test/api", apiKey: "mv_fixture_only" }, fetcher);
  const first = await source.page(null, since);
  assert.equal(new URL(first.nextPage!).pathname, "/api/v1/cards");
  next = "https://external.test/v1/cards?limit=200";
  await assert.rejects(source.page(first.nextPage, since), /fuera de alcance/);
  assert.equal(new URL(requests[1]).pathname, "/api/v1/cards");
  assert.ok(requests.every(url => new URL(url).hostname === "mault.test"));
  next = "https://mault.test/v1/cards?limit=200&cursor=third";
  await assert.rejects(source.page(null, since), /invalida/);
  await assert.rejects(source.page("https://external.test/cards", since), /fuera de alcance/);
  assert.equal(requests.length, 3);
});

const imageCopy = (extra = {}) => normalizeMaultCopy({object:"scanned_card",id:"image-qa",card_id:"sv08-042",name:"Milotic ex",game:"pokemon",set:"sv08",set_name:"Surging Sparks",collector_number:"042",lang:"en",finish:"foil",foil_type:"Holo",stamp:null,condition:"NM",needs_review:false,...extra});
const imageDetail = {id:"sv08-042",name:"Milotic ex",localId:"042",set:{id:"sv08",name:"Surging Sparks",cardCount:{official:191}},image:"https://assets.tcgdex.net/en/sv/sv08/042"};
function catalogFixture(detail:unknown=imageDetail,summaries:unknown=[{id:"sv08-042",name:"Milotic ex",localId:"042"}],directStatus=200) {
  const calls:string[]=[];
  const fetcher:typeof fetch=async(target,options)=>{
    const url=new URL(String(target));calls.push(url.href);assert.equal(options?.redirect,"error");
    assert.ok(!(options?.headers as Record<string,string>|undefined)?.["X-API-Key"]);
    if(url.hostname==="api.tcgdex.net") {
      if(url.search)return Response.json(summaries);
      if(url.pathname.endsWith("/foreign-id")||directStatus!==200)return new Response("",{status:directStatus===200?404:directStatus});
      return Response.json(detail);
    }
    assert.equal(url.hostname,"assets.tcgdex.net");
    return new Response(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64"),{headers:{"content-type":"image/png"}});
  };
  return {calls,fetcher};
}
test("Mault finds an image by exact name, number and expansion when the external ID is missing from the catalog",async()=>{
  const mock=catalogFixture(imageDetail,[{id:"sv08-217",name:"Milotic ex",localId:"217"},{id:"sv08-042",name:"Milotic ex",localId:"042"}]);
  const result=await resolveMaultImage(imageCopy({card_id:"foreign-id",collector_number:"42/191"}),mock.fetcher);
  assert.equal(result.imageUrl,imageDetail.image+"/high.webp");assert.equal(result.expansion,"Surging Sparks");
  const query=new URL(mock.calls.find(c=>c.includes("?"))!);assert.equal(query.searchParams.get("name"),"eq:Milotic ex");assert.equal(query.searchParams.get("set.id"),"eq:sv08");
  assert.ok(mock.calls.every(c=>["api.tcgdex.net","assets.tcgdex.net"].includes(new URL(c).hostname)));
});
test("Mault rejects wrong names, genders, expansions, numbers and denominators even if the external ID matches",async()=>{
  for(const detail of[{...imageDetail,name:"Other"},{...imageDetail,set:{...imageDetail.set,name:"Team Up"}},{...imageDetail,set:{...imageDetail.set,id:"sv07"}},{...imageDetail,localId:"043"},{...imageDetail,set:{...imageDetail.set,cardCount:{official:190}}}]){
    const mock=catalogFixture(detail);await assert.rejects(resolveMaultImage(imageCopy({collector_number:"042/191"}),mock.fetcher),/no coincide/);assert.ok(mock.calls.every(c=>!c.includes("assets.tcgdex.net")));
  }
  const gender=catalogFixture({...imageDetail,name:"Nidoran♂"},[]);await assert.rejects(resolveMaultImage(imageCopy({name:"Nidoran♀"}),gender.fetcher),/unica/);
});
test("Mault refuses ambiguous/truncated search, wrong image language and stamps without choosing a convenient result",async()=>{
  for(const summaries of[[{id:"a",name:"Milotic ex",localId:"042"},{id:"b",name:"Milotic ex",localId:"042"}],Array.from({length:100},()=>({id:"a",name:"Milotic ex",localId:"042"}))]){
    const mock=catalogFixture(imageDetail,summaries);await assert.rejects(resolveMaultImage(imageCopy({card_id:"foreign-id"}),mock.fetcher),/unica/);assert.ok(mock.calls.every(c=>!c.includes("assets.tcgdex.net")));
  }
  const wrong=catalogFixture({...imageDetail,image:"https://assets.tcgdex.net/es/sv/sv08/042"});await assert.rejects(resolveMaultImage(imageCopy(),wrong.fetcher),/idioma/);
  const stamped=catalogFixture();await assert.rejects(resolveMaultImage(imageCopy({stamp:"Prize Pack"}),stamped.fetcher),/manual/);await assert.rejects(resolveMaultImage(imageCopy({game:"pokemonjp",lang:"ja"}),stamped.fetcher),/manual/);assert.equal(stamped.calls.length,0);
  const rate=catalogFixture(imageDetail,[],429);await assert.rejects(resolveMaultImage(imageCopy(),rate.fetcher),/429/);assert.equal(rate.calls.length,1);
});

test("Mault image verification refuses other hosts, languages, redirects and non-image payloads", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (_url, options) => { calls++; assert.equal(options?.redirect, "error");
    return new Response("<html>not an image</html>", { headers: { "content-type": "image/png" } }); };
  for (const url of ["https://other.test/es/card.webp", "https://assets.tcgdex.net/en/card.webp", "https://assets.tcgdex.net/es/card.webp?redirect=x", "http://assets.tcgdex.net/es/card.webp"]) {
    await assert.rejects(verifyMaultImage(url, "es", fetcher), /fuera/);
  }
  assert.equal(calls, 0);
  await assert.rejects(verifyMaultImage("https://assets.tcgdex.net/es/card.webp", "es", fetcher), /imagen valida/);
  assert.equal(calls, 1);
});
