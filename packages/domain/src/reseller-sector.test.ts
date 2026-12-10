import assert from "node:assert/strict";
import { test } from "node:test";
import { isResellerSectorApiPath, resellerSectorEnabled } from "./reseller-sector.js";

test("reseller retirement covers auth, portal, admin operations and new order assignment", () => {
  assert.equal(resellerSectorEnabled, false);
  for (const path of ["/reseller/auth/login", "/reseller/auth/me", "/reseller/portal", "/reseller/portal/orders/id/confirm",
    "/resellers", "/resellers/", "/resellers/id", "/resellers/id/assignments/batch", "/resellers/id/settlements", "/sales/id/assign-reseller"])
    assert.equal(isResellerSectorApiPath(path), true, path);
});
test("retirement does not catch general auth, order cleanup, inventory reset, store or tournaments", () => {
  for (const path of ["/resellers-fake", "/reseller-fake", "/auth/login", "/auth/logout", "/sales", "/sales/id/cancel",
    "/sales/id/complete", "/inventory/available-reset/apply", "/inventory/view", "/store/catalog", "/tournaments", "/users"])
    assert.equal(isResellerSectorApiPath(path), false, path);
});
