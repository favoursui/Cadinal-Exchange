import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { loadTS } from "./load-ts.mjs";

const { subscribeAnalytics, analyticsSnapshot } = loadTS("src/features/analytics/use-analytics.ts");

test("charts share one request per query and discard cached data after unmount", async t => {
  const path = "transactions?range=24H";
  const previous = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:3001";
  t.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = previous;
  });
  t.mock.timers.enable({apis:["setTimeout"]});
  let response = {status:"ready", buckets:[]};
  const fetch = t.mock.method(globalThis,"fetch",async () => {
    if (!response) throw new Error("offline");
    return Response.json(response);
  });
  const first = subscribeAnalytics(path, () => {});
  const second = subscribeAnalytics(path, () => {});
  await setImmediate();
  assert.equal(fetch.mock.callCount(),1);
  assert.deepEqual(analyticsSnapshot(path).data,response);
  assert.equal(analyticsSnapshot("transactions?range=7D").data,undefined);
  first();
  response = null;
  t.mock.timers.tick(30000);
  await setImmediate();
  assert.equal(fetch.mock.callCount(),2);
  assert.ok(analyticsSnapshot(path).delayedSince);
  assert.equal(analyticsSnapshot(path).data.status,"ready");
  response = {status:"delayed", checkedAt:"2026-01-01T00:00:00Z", buckets:[]};
  t.mock.timers.tick(30000);
  await setImmediate();
  assert.equal(analyticsSnapshot(path).delayedSince,response.checkedAt);
  response = {status:"indexing"};
  t.mock.timers.tick(30000);
  await setImmediate();
  assert.deepEqual(analyticsSnapshot(path).data,response, "a rebuilding index invalidates old totals");
  second();
  assert.equal(analyticsSnapshot(path).data,undefined);
  t.mock.timers.tick(30000);
  assert.equal(fetch.mock.callCount(),4);
});
