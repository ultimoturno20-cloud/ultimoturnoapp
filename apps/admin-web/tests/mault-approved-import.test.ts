import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultMaultSyncConfig, type MaultCopyView, type MaultPricedIntakePreview } from "@ultimoturno/domain";
import { importApprovedMault } from "../src/mault-approved-import.js";

const row = (id: string, status = "pending", approved = true): MaultCopyView => ({ copyId: id, status, appliedAt: status === "imported" ? "2026-12-11T00:00:00Z" : null,
  inventoryItemId: null, resolved: null, reasons: [], copy: { copyId: id, cardId: id, collectionId: "qa", game: "pokemon", sourceGame: "pokemon", setName: "QA", stamp: null,
    reviewed: approved, needsReview: !approved, sourceUpdatedAt: "2026-12-11T00:00:00Z", name: id, setCode: "qa", number: "001", language: "EN", sourceLanguage: "en",
    condition: "NM", finish: "normal", sourceFinish: "nonfoil", sourceFoilType: "", tcgplayerProductId: null, issues: [], location: { id: "box", name: "QA", position: 1 } } });

function fixture(rows: MaultCopyView[]) {
  const calls: Array<{ path: string; body?: unknown }> = [];
  let selectedIds:string[]=[];
  const state = { config: { ...defaultMaultSyncConfig(), enabled: true, requireReviewed: true, acceptRecordedCondition: true },
    blocked: false, failApply: false, stop: false, stopAfterSample: false, reviewedAfterSample: true, statusCalls: 0, changedFinalPolicy: false, malformed: false };
  const request = async <T>(path: string, options?: { body?: unknown }) => {
    calls.push({ path, body: options?.body });
    if (path.endsWith("/status")) { state.statusCalls++; return { configured: true, config: state.changedFinalPolicy && state.statusCalls === 3 ? { ...state.config, autoImport: true } : state.config,
      baselineComplete: true, morePages: false } as T; }
    if (path.endsWith("/read")) return { staged: rows.length, more: false, imported: 0 } as T;
    if (path.includes("/preview?")) { const offset = Number(new URL("https://qa" + path).searchParams.get("offset"));
      return { copies: rows.slice(offset, offset + 50), totals: { all: rows.length }, offset, limit: 50 } as T; }
    if (path.endsWith("/priced/preview")) {
      const ids = (options?.body as { copyIds: string[] }).copyIds;
      selectedIds=ids;
      if (state.stopAfterSample) state.stop = true;
      return { previewId:"11111111-1111-4111-8111-111111111111",snapshotHash:"a".repeat(64),generatedAt:"2026-12-11T00:00:00Z",expiresAt:"2099-01-01T00:00:00Z",
        canApply: !state.blocked&&state.reviewedAfterSample, lines: rows.filter(r => ids.includes(r.copyId)).map(r => ({ copyId:r.copyId,fingerprint:"qa",name:r.copy.name,
        expansion:"QA",number:"001",language:"EN",condition:"NM",finish:"normal",action:"create",inventoryItemId:null, quantityBefore: 0, quantityAfter: 1,
        salePrice:state.malformed?null:{source:"tcgplayer",referenceUsd:2.75,exchangeRateArs:1234,priceArs:3400,priceUsd:2.76},
        reasons: state.blocked ? ["Sin coincidencia exacta"] : !state.reviewedAfterSample?["Aprobá esta carta en Mault."]:[] })) } as MaultPricedIntakePreview as T;
    }
    if (path.endsWith("/apply")) {
      const ids = selectedIds;
      for (const r of rows.filter(r => ids.includes(r.copyId))) { r.appliedAt = "2026-12-11T01:00:00Z"; r.status = "imported"; }
      if (state.failApply) throw Error("Respuesta perdida QA");
      return { imported: ids.length, repeated: 0 } as T;
    }
    throw Error("Unexpected fixture call");
  };
  return { request, calls, state };
}

test("one manual action discovers approved new copies across all pages, reuses source condition and applies once", async () => {
  const f = fixture([...Array.from({ length: 49 }, (_, i) => row(`history-${i}`, "baseline")), row("imported", "imported"), row("a"), row("b"), row("c"), row("unapproved", "pending", false)]);
  const result = await importApprovedMault(f.request, () => {}, () => false);
  assert.equal(result.imported, 3);
  assert.ok(f.calls.some(c => c.path.endsWith("offset=50")));
  const sample = f.calls.find(c => c.path.endsWith("/priced/preview"))!;
  assert.deepEqual(sample.body, { copyIds: ["a", "b", "c"] });
  const applies = f.calls.filter(c => c.path.endsWith("/apply")); assert.equal(applies.length, 1);
  const body = applies[0].body as { previewId:string;snapshotHash:string;requestId:string };
  assert.deepEqual(Object.keys(body).sort(),["previewId","requestId","snapshotHash"]);
  assert.equal(body.previewId,"11111111-1111-4111-8111-111111111111");assert.equal(body.snapshotHash,"a".repeat(64));assert.ok(body.requestId);
  assert.ok(!f.calls.some(c => c.path.endsWith("/config")));
});

test("missing quote, revoked approval and blocked identity never call apply; new items need no existing ficha and batches over three are not truncated", async () => {
  for (const mode of ["blocked", "revoked", "malformed"] as const) {
    const f = fixture([row("a")]); f.state.blocked = mode === "blocked"; f.state.reviewedAfterSample = mode !== "revoked"; f.state.malformed = mode === "malformed";
    const result = await importApprovedMault(f.request, () => {}, () => false);
    assert.equal(result.preview?.canApply, false); assert.equal(f.calls.some(c => c.path.endsWith("/apply")), false);
  }
  const f = fixture([row("a"), row("b"), row("c"), row("d")]);
  await assert.rejects(importApprovedMault(f.request, () => {}, () => false), /más de tres/);
  assert.equal(f.calls.some(c => c.path.endsWith("/priced/preview") || c.path.endsWith("/apply")), false);
});

test("stored policy and automatic-import guards are checked before reading and before committing", async () => {
  for (const key of ["acceptRecordedCondition", "requireReviewed", "autoImport"] as const) {
    const f = fixture([row("a")]); f.state.config[key] = key === "autoImport";
    await assert.rejects(importApprovedMault(f.request, () => {}, () => false)); assert.equal(f.calls.length, 1);
  }
  const f = fixture([row("a")]); f.state.changedFinalPolicy = true;
  await assert.rejects(importApprovedMault(f.request, () => {}, () => false), /automática/);
  assert.equal(f.calls.some(c => c.path.endsWith("/apply")), false);
});

test("empty, stop and lost-response recovery never manufacture intake or blindly replay POST apply", async () => {
  const empty = fixture([row("history", "baseline"), row("already", "imported"), row("unapproved", "pending", false)]);
  assert.equal((await importApprovedMault(empty.request, () => {}, () => false)).imported, 0);
  assert.equal(empty.calls.some(c => c.path.endsWith("/priced/preview")), false);
  const stop = fixture([row("a")]);
  assert.equal((await importApprovedMault(stop.request, () => {}, () => true)).stopped, true); assert.equal(stop.calls.some(c => c.path.endsWith("/apply")), false);
  const lateStop = fixture([row("a")]); lateStop.state.stopAfterSample = true;
  assert.equal((await importApprovedMault(lateStop.request, () => {}, () => lateStop.state.stop)).stopped, true);
  assert.equal(lateStop.calls.some(c => c.path.endsWith("/apply")), false);
  const lost = fixture([row("a")]); lost.state.failApply = true;
  await assert.rejects(importApprovedMault(lost.request, () => {}, () => false), /Respuesta perdida/);
  lost.state.failApply = false;
  assert.equal((await importApprovedMault(lost.request, () => {}, () => false)).imported, 0);
  assert.equal(lost.calls.filter(c => c.path.endsWith("/apply")).length, 1);
});
