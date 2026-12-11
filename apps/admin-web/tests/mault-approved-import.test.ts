import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultMaultSyncConfig, type MaultCopyView, type MaultSamplePreview } from "@ultimoturno/domain";
import { importApprovedMault } from "../src/mault-approved-import.js";

const row = (id: string, status = "pending", approved = true): MaultCopyView => ({ copyId: id, status, appliedAt: status === "imported" ? "2026-12-11T00:00:00Z" : null,
  inventoryItemId: null, resolved: null, reasons: [], copy: { copyId: id, cardId: id, collectionId: "qa", game: "pokemon", sourceGame: "pokemon", setName: "QA", stamp: null,
    reviewed: approved, needsReview: !approved, sourceUpdatedAt: "2026-12-11T00:00:00Z", name: id, setCode: "qa", number: "001", language: "EN", sourceLanguage: "en",
    condition: "NM", finish: "normal", sourceFinish: "nonfoil", sourceFoilType: "", tcgplayerProductId: null, issues: [], location: { id: "box", name: "QA", position: 1 } } });

function fixture(rows: MaultCopyView[]) {
  const calls: Array<{ path: string; body?: unknown }> = [];
  const state = { config: { ...defaultMaultSyncConfig(), enabled: true, requireReviewed: true, acceptRecordedCondition: true },
    blocked: false, failApply: false, stop: false, stopAfterSample: false, reviewedAfterSample: true, statusCalls: 0, changedFinalPolicy: false, malformed: false };
  const request = async <T>(path: string, options?: { body?: unknown }) => {
    calls.push({ path, body: options?.body });
    if (path.endsWith("/status")) { state.statusCalls++; return { configured: true, config: state.changedFinalPolicy && state.statusCalls === 3 ? { ...state.config, autoImport: true } : state.config,
      baselineComplete: true, morePages: false } as T; }
    if (path.endsWith("/read")) return { staged: rows.length, more: false, imported: 0 } as T;
    if (path.includes("/preview?")) { const offset = Number(new URL("https://qa" + path).searchParams.get("offset"));
      return { copies: rows.slice(offset, offset + 50), totals: { all: rows.length }, offset, limit: 50 } as T; }
    if (path.endsWith("/sample")) {
      const ids = (options?.body as { copyIds: string[] }).copyIds;
      if (state.stopAfterSample) state.stop = true;
      return { canApply: !state.blocked, lines: rows.filter(r => ids.includes(r.copyId)).map(r => ({ copy: state.reviewedAfterSample ? r : { ...r, copy: { ...r.copy, reviewed: false } },
        inventoryItemId: state.malformed ? null : "11111111-1111-4111-8111-111111111111", quantityBefore: 0, quantityAfter: 1, priceArs: 1250.5, priceUsd: 2.75, reasons: state.blocked ? ["Sin coincidencia exacta"] : [] })) } as MaultSamplePreview as T;
    }
    if (path.endsWith("/apply")) {
      const ids = (options?.body as { copyIds: string[] }).copyIds;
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
  const sample = f.calls.find(c => c.path.endsWith("/sample"))!;
  assert.deepEqual(sample.body, { copyIds: ["a", "b", "c"], conditionConfirmed: false });
  const applies = f.calls.filter(c => c.path.endsWith("/apply")); assert.equal(applies.length, 1);
  const body = applies[0].body as { expected: Array<{ copyId: string; fingerprint: string }>; conditionConfirmed: boolean; confirmNotCounted: boolean };
  assert.equal(body.conditionConfirmed, false); assert.equal(body.confirmNotCounted, true);
  assert.deepEqual(body.expected.map(e => e.copyId), ["a", "b", "c"]); assert.ok(body.expected.every(e => e.fingerprint));
  assert.ok(!f.calls.some(c => c.path.endsWith("/config")));
});

test("missing matches, revoked approval and invalid item never call apply; batches over three are not truncated", async () => {
  for (const mode of ["blocked", "revoked", "malformed"] as const) {
    const f = fixture([row("a")]); f.state.blocked = mode === "blocked"; f.state.reviewedAfterSample = mode !== "revoked"; f.state.malformed = mode === "malformed";
    const result = await importApprovedMault(f.request, () => {}, () => false);
    assert.equal(result.sample?.canApply, false); assert.equal(f.calls.some(c => c.path.endsWith("/apply")), false);
  }
  const f = fixture([row("a"), row("b"), row("c"), row("d")]);
  await assert.rejects(importApprovedMault(f.request, () => {}, () => false), /más de tres/);
  assert.equal(f.calls.some(c => c.path.endsWith("/sample") || c.path.endsWith("/apply")), false);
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
  assert.equal(empty.calls.some(c => c.path.endsWith("/sample")), false);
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
