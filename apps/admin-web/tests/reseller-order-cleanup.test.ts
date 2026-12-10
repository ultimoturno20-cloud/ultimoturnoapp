import assert from "node:assert/strict";
import { test } from "node:test";
import { pendingResellerOrders, cancelResellerOrders } from "../src/reseller-order-cleanup.js";

const order = { id: "pending", customerName: "Comprador QA", saleType: "reservation", status: "pending", assignedResellerUserId: "reseller-qa", totalArs: 900 };
test("cleanup targets all linked pending/packed reservations, never direct buyers or paid history", () => {
  const source = [order, { ...order, id: "packed", status: "packed" }, { ...order, id: "direct", assignedResellerUserId: undefined },
    { ...order, id: "paid", status: "paid" }, { ...order, id: "delivered", status: "delivered" }, { ...order, id: "cancelled", status: "cancelled" },
    { ...order, id: "sale", saleType: "sale" }, order];
  assert.deepEqual(pendingResellerOrders(source).map(o => o.id), ["pending", "packed"]);
  assert.equal(pendingResellerOrders(Array.from({ length: 250 }, (_, i) => ({ ...order, id: String(i) }))).length, 250);
});
test("cleanup cancels once per ID in sequence, stops on uncertain response and never silently retries", async () => {
  const sent: string[] = []; const progress: number[] = [];
  await assert.rejects(cancelResellerOrders([order, { ...order, id: "failed" }, { ...order, id: "later" }], async id => {
    sent.push(id); if (id === "failed") throw new Error("Respuesta perdida QA");
  }, count => progress.push(count)), /Respuesta perdida/);
  assert.deepEqual(sent, ["pending", "failed"]); assert.deepEqual(progress, [1]);
  assert.equal(await cancelResellerOrders([], async () => assert.fail("No targets"), () => undefined), 0);
});
