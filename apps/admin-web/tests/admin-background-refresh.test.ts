import assert from "node:assert/strict";
import { test } from "node:test";
import { createAdminApi } from "../src/admin-api.js";
import { createBackgroundRefresh } from "../src/admin-background-refresh.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });

test("held background polls share one read, stop before explicit refresh, and never apply their late response", async () => {
  const held = deferred<{ buyer: string }>(); let requests = 0; let applied = "";
  const read = createBackgroundRefresh(async signal => {
    requests++;
    const value = await held.promise;
    if (!signal.aborted) applied = value.buyer;
  }, () => true);
  const first = read.refresh(), second = read.refresh();
  assert.equal(first, second); await tick(); assert.equal(requests, 1);
  const stopped = read.stop(); held.resolve({ buyer: "old buyer" }); await stopped;
  applied = "explicit fresh buyer"; await first;
  assert.equal(applied, "explicit fresh buyer");
});

test("a full sector refresh prevents background reads; a failed poll can recover on the next tick", async () => {
  let busy = true, requests = 0;
  const read = createBackgroundRefresh(async () => { requests++; if (requests === 1) throw Error("fixture offline"); }, () => !busy);
  await read.refresh(); assert.equal(requests, 0);
  busy = false; await assert.rejects(read.refresh(), /offline/);
  await read.refresh(); assert.equal(requests, 2);
  await read.stop();
});

test("write barriers still discard old claim data and retry with the saved buyer without stock or price writes", async () => {
  const calls: Array<{ path: string; method: string; response: ReturnType<typeof deferred<Response>> }> = [];
  const client = createAdminApi({ url: p => p, session: () => "synthetic-admin", fetch: (async (path, init) => {
    const response = deferred<Response>(); calls.push({ path: String(path), method: init?.method || "GET", response });
    if (calls.length > 2) response.resolve(json({ buyer: "new buyer" }));
    return response.promise;
  }) as typeof fetch });
  let buyer = "";
  const read = createBackgroundRefresh(signal => client.readAndApply(() => client.request<{ buyer: string }>("/claims", { signal }), next => {
    if (!signal.aborted) buyer = next.buyer;
  }), () => true);
  const polling = read.refresh(); await tick();
  const saving = client.request("/claims/cards/qa", { method: "PUT", body: { buyer: "new buyer" } });
  calls[0].response.resolve(json({ buyer: "old buyer" })); await tick();
  calls[1].response.resolve(json({ buyer: "new buyer" })); await saving; await tick();
  await polling;
  assert.equal(buyer, "new buyer");
  assert.equal(calls.filter(c => c.method === "PUT").length, 1);
  assert.ok(calls.filter(c => c.method === "GET").length >= 2);
  assert.ok(calls.every(c => c.path.startsWith("/claims")));
});

test("stopping before the queued background read starts does not send a request", async () => {
  let requests = 0;
  const read = createBackgroundRefresh(async () => { requests++; }, () => true);
  const scheduled = read.refresh(); const stopped = read.stop();
  await Promise.allSettled([scheduled, stopped]); assert.equal(requests, 0);
});
