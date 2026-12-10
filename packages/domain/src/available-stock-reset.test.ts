import assert from "node:assert/strict";
import test from "node:test";
import { availableStockResetQuantities } from "./available-stock-reset.js";

test("removes only available units and keeps every packaged reservation", () => {
  assert.deepEqual(availableStockResetQuantities(12, 5, 5), { unitsToRemove: 7, quantityOnHandAfter: 5 });
  assert.deepEqual(availableStockResetQuantities(0, 0, 0), { unitsToRemove: 0, quantityOnHandAfter: 0 });
  assert.deepEqual(availableStockResetQuantities(5, 5, 5), { unitsToRemove: 0, quantityOnHandAfter: 5 });
});

test("rejects broken counters instead of silently repairing real orders", () => {
  for (const counts of [[4, 5, 5], [12, 0, 5], [12, 5, 0], [12, 4, 5]]) {
    assert.throws(() => availableStockResetQuantities(counts[0], counts[1], counts[2]), /reservas no coinciden/);
  }
});

test("rejects nonintegral, negative, nonfinite and unsafe values in any counter", () => {
  for (const invalid of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    for (let index = 0; index < 3; index++) {
      const counts = [3, 3, 3];
      counts[index] = invalid;
      assert.throws(() => availableStockResetQuantities(counts[0], counts[1], counts[2]), /Cantidades invalidas/);
    }
  }
});

test("paying an old package after a new intake leaves new availability unchanged", () => {
  const reset = availableStockResetQuantities(15, 4, 4);
  const scannedUnits = 6;
  const onHandAfterIntake = reset.quantityOnHandAfter + scannedUnits;
  // Normal completion deducts the packaged units from both counters.
  assert.equal((onHandAfterIntake - 4) - (4 - 4), scannedUnits);
  // Cancellation releases the package into availability; it must not be rescanned.
  assert.equal(onHandAfterIntake - (4 - 4), scannedUnits + 4);
});
