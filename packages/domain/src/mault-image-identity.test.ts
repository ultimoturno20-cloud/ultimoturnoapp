import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMaultCopy, maultCopyFingerprint } from "./mault-intake.js";
import { maultResolvedImageMatches, maultImageTextKey } from "./mault-sync.js";

const copy = normalizeMaultCopy({object:"scanned_card",id:"image-qa",card_id:"qa-001",name:"Nidoran♀",game:"pokemon",set:"qa",set_name:"QA Expansion",collector_number:"001",lang:"en",finish:"nonfoil",foil_type:null,stamp:null,condition:"NM",needs_review:false});
const image = {imageUrl:"https://assets.tcgdex.net/en/qa/001/high.webp",name:copy.name,expansion:copy.setName,verifiedFingerprint:maultCopyFingerprint(copy),verifiedBy:"tcgdex" as const};
test("Mault image identity keeps gender, stars and punctuation that distinguish card names",()=>{
  assert.equal(maultResolvedImageMatches(copy,image),true);
  for(const name of["Nidoran♂","Nidoran","Nidoran♀ ☆"])assert.equal(maultResolvedImageMatches({...copy,name},image),false);
  assert.notEqual(maultImageTextKey("Unown !"),maultImageTextKey("Unown ?"));
});
test("Mault image identity invalidates name, expansion and printing edits without changing legacy receipt fingerprints",()=>{
  assert.equal(maultCopyFingerprint({...copy,name:"Other"}),image.verifiedFingerprint);
  for(const change of[{name:"Other"},{setName:"Another Expansion"},{number:"002"},{language:"ES"},{finish:"holo" as const}])assert.equal(maultResolvedImageMatches({...copy,...change},image),false);
  assert.equal(maultResolvedImageMatches(copy,null),false);
});
test("Mault image identity normalizes accents, case and typographic apostrophes without losing non-Latin text",()=>{
  assert.equal(maultImageTextKey("  POKÉMON  "),maultImageTextKey("pokemon"));
  assert.equal(maultImageTextKey("Team Rocket’s"),maultImageTextKey("Team Rocket's"));
  assert.notEqual(maultImageTextKey("ピカチュウ"),maultImageTextKey("ライチュウ"));
});
