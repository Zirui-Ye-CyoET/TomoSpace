import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
const out = {};
vm.runInNewContext(fs.readFileSync("volume-api.js", "utf8"), {
  window: out,
  DOMException,
});
test("foreground requests supersede waiting predictions and cancel obsolete tasks", async () => {
  const q = new out.ReadQueue(),
    order = [];
  const submit = (fn, bg = false, ctrl = new AbortController()) =>
    q.schedule(fn, ctrl.signal, bg);
  let unlock;
  const a = submit(() => new Promise((r) => (unlock = r)));
  const b = submit(() => order.push("warm"), true);
  const c = new AbortController();
  const skip = submit(() => order.push("cancelled"), true, c);
  c.abort();
  const fast = submit(() => order.push("selected"));
  await fast;
  await assert.rejects(skip, { name: "AbortError" });
  assert.deepEqual(order, ["selected"]);
  unlock();
  await Promise.all([a, b]);
  assert.deepEqual(order, ["selected", "warm"]);
  assert.equal(q.cancelled, 1);
});
test("two is the foreground concurrency ceiling", async () => {
  const q = new out.ReadQueue();
  let active = 0,
    max = 0;
  await Promise.all(
    Array.from({ length: 10 }, () =>
      q.schedule(async () => {
        max = Math.max(++active, max);
        await new Promise((r) => setTimeout(r, 5));
        active--;
      }, new AbortController().signal),
    ),
  );
  assert.equal(max, 2);
});
