import test from "node:test";
import assert from "node:assert/strict";
import { buildClaimLabelBlocks, claimLabelsFromPreview, placeClaimLabels, wrapLabelText, claimLabelPrice } from "../src/claim-labels.js";
import type { ClosedClaimExport } from "@ultimoturno/domain";

test("A4 labels keep 60mm width, all rows, totals and continuation names inside printable pages", () => {
  const data: ClosedClaimExport = { claim: { id: "qa", name: "Claim QA", closedAt: "" }, leftovers: [], buyers: [
    { buyer: "José ピカチュウ", units: 240, totalArs: 240000, totalUsd: 1.25, lines: Array.from({ length: 120 }, (_, i) => ({
      name: "Carta " + i + " Edicion QA " + "X".repeat(60), quantity: 2, unitPriceArs: 1000, unitPriceUsd: 0,
      totalArs: 2000, totalUsd: 0, free: false })) },
    { buyer: "Solo Free", units: 1, totalArs: 0, totalUsd: 0, lines: [{ name: "Premio", quantity: 1, unitPriceArs: 0, unitPriceUsd: 0, totalArs: 0, totalUsd: 0, free: true }] }
  ] };
  const measure = (text: string) => Array.from(text).length * 1.5;
  const blocks = buildClaimLabelBlocks(data, measure);
  const text = blocks.flatMap(block => block.lines).join(" ");
  for (let i = 0; i < 120; i++) assert.ok(text.includes("Carta " + i + " "));
  assert.ok(text.includes("Total:")); assert.ok(text.includes("Premio"));
  assert.ok(!text.includes("Unit.:")); assert.ok(!text.includes("Subtotal:")); assert.ok(!text.includes("unidades"));
  assert.ok(!blocks.some(block => block.header.includes("ULTIMOTURNO") || block.header.includes("Claim QA")));
  assert.ok(blocks.filter(block => block.buyer === "José ピカチュウ").length > 1);
  for (const block of blocks) {
    assert.ok(block.header.includes(block.buyer)); assert.ok(block.height <= 270);
    for (const line of [...block.header, ...block.lines]) assert.ok(measure(line) <= 54);
  }
  for (const place of placeClaimLabels(blocks)) {
    assert.ok(place.x >= 10 && place.x + 60 <= 200);
    assert.ok(place.y >= 10 && place.y + place.block.height <= 287);
  }
  assert.ok(wrapLabelText("A".repeat(300), measure).every(line => measure(line) <= 54));
  assert.equal(claimLabelPrice(0, 2.34), "USD $ 2,34");
});

test("compact label contains exactly buyer, card names and buyer total", () => {
  const data: ClosedClaimExport = { claim: { id: "qa", name: "Claim QA", closedAt: "" }, leftovers: [], buyers: [{
    buyer: "Comprador QA", units: 2, totalArs: 3000, totalUsd: 0, lines: ["Carta 1", "Carta 2"].map(name => ({
      name, quantity: 1, unitPriceArs: 1500, unitPriceUsd: 0, totalArs: 1500, totalUsd: 0, free: false }))
  }] };
  const [block] = buildClaimLabelBlocks(data, text => text.length);
  assert.deepEqual(block.header, ["Comprador QA"]);
  assert.deepEqual(block.lines, ["Carta 1", "Carta 2", "Total: ARS $ 3.000,00"]);
  assert.ok(block.height < 30);
});

test("active label preview keeps card names, frees and exact buyer totals without modifying input", () => {
  const preview = { claimId: "active", claimName: "Claim abierto", buyers: [{ buyer: "Ana", units: 3,
    totalArs: 0.1 + 0.2, totalUsd: 2.34, lines: [
      { kind: "card" as const, productName: "Pikachu", expansionName: "Scarlet & Violet 151", cardNumber: "025/165", displayName: "Pikachu - ARS 999", quantity: 2,
        unitPriceArs: 0.15, unitPriceUsd: 0, lineTotalArs: 0.3, lineTotalUsd: 0 },
      { kind: "free" as const, productName: "", displayName: "FREE - Premio", quantity: 1,
        unitPriceArs: 0, unitPriceUsd: 0, lineTotalArs: 0, lineTotalUsd: 0 }
    ] }] };
  const before = structuredClone(preview);
  const result = claimLabelsFromPreview(preview, "active");
  assert.equal(result.buyers[0].totalArs, 0.3);
  assert.deepEqual(result.buyers[0].lines.map(line => line.name), ["Pikachu - Scarlet & Violet 151 - #025/165", "Premio"]);
  assert.equal(result.buyers[0].lines[1].free, true);
  assert.equal(result.buyers[0].units, 3);
  assert.equal(result.claim.closedAt, "");
  assert.deepEqual(preview, before);
  assert.throws(() => claimLabelsFromPreview(preview, "other"), /claim activo cambio/);
  assert.deepEqual(claimLabelsFromPreview({ ...preview, buyers: [] }, "active").buyers, []);
});
