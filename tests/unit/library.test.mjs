import {Runtime} from "../live.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
const {
  expandSlab,
  parseTags,
  matchRecord,
  csvRecord,
} = Runtime;
test("padding expands from raw cuts without cumulative drift and clips at the available depth", () => {
  const p = { lo: 4, hi: 39, cuts: [6, 26] };
  assert.deepEqual(expandSlab(p), [4, 29]);
  assert.deepEqual(expandSlab(p, [0, 100]), [6, 39]);
  assert.deepEqual(expandSlab(p, [0, 0]), [6, 26]);
  assert.deepEqual(p.cuts, [6, 26]);
});
test("exact Unicode tags with QC and date intersection", () => {
  const r = {
    project: "Virus",
    date: "20261104",
    tags: parseTags("Microtubule\uFF0C ribosome, microtubule;mitochondria"),
    review: { ice: "Not visible", decision: "Keep" },
  };
  assert.equal(r.tags.length, 3);
  const q = {
    tags: ["microtubule", "mitochondria"],
    project: "Virus",
    date: "20261104",
    qc: { ice: "Not visible", decision: "Keep" },
  };
  assert(matchRecord(r, q));
  assert(!matchRecord(r, { ...q, date: "20261211" }));
  assert(!matchRecord(r, { ...q, tags: ["micro", "mitochondria"] }));
  assert(matchRecord(r, { ...q, tags: ["micro", "mitochondria"], any: true }));
  assert(!matchRecord(r, { ...q, qc: { decision: "Revisit" } }));
});
test("CSV quotes notes and treats formula-like tags as text", () => {
  assert.equal(csvRecord(['a"b', "=1+2"]), '"a""b","\'=1+2"');
});
