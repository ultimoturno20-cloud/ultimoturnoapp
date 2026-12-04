import test from "node:test";
import assert from "node:assert/strict";
import { formatClaimLabelCard } from "./closed-claim.js";
test("label identity keeps exact set and collector number with safe missing metadata", () => {
  assert.equal(formatClaimLabelCard("Pikachu", "151", "025/165"), "Pikachu - 151 - #025/165");
  assert.equal(formatClaimLabelCard("Eevee", "Promos", "#SVP 027"), "Eevee - Promos - #SVP 027");
  assert.equal(formatClaimLabelCard("Carta", "", "001"), "Carta - #001");
  assert.equal(formatClaimLabelCard("Carta", "Set"), "Carta - Set");
  assert.equal(formatClaimLabelCard("Premio"), "Premio");
});
