// =========================================================================
// v0.9.5 Filament Round-Trip Continuity & Polarity Cleaning Engine
// =========================================================================
(() => {
  const statusEl = $("#filCleanStatus");
  if (!statusEl) return;

  function _unit(v) {
    const L = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / L, v[1] / L, v[2] / L];
  }
  function _dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function _distNm(a, b, sp) {
    return Math.hypot((a[0] - b[0]) * sp[0], (a[1] - b[1]) * sp[1], (a[2] - b[2]) * sp[2]);
  }
  function _particleAxis(r, sp) {
    if (r.tail && r.head && _distNm(r.tail,r.head,sp)>1e-9) return _unit([(r.head[0] - r.tail[0]) * sp[0], (r.head[1] - r.tail[1]) * sp[1], (r.head[2] - r.tail[2]) * sp[2]]);
    if (r.tangent && Math.hypot(...r.tangent)>1e-9) return _unit(r.tangent);
    return null;
  }

  function _groupIntoTubes(o, maxSpacingNm, sp) {
    const n = o.items.length;
    const pts = o.items.map((it) => it[0]);
    const recs = Runtime.identify(o).records;
    const hasIds = recs.some((r) => r.tubeId != null);
    if (hasIds) {
      const tubes = new Map();
      for (let i = 0; i < n; i++) {
        const tid = recs[i].tubeId ?? ("unassigned_" + i);
        if (!tubes.has(tid)) tubes.set(tid, []);
        tubes.get(tid).push(i);
      }
      return Array.from(tubes.values());
    }
    return ModelAnalysis.groups(pts,sp,maxSpacingNm);
  }

  function _orderChain(indices, pts, recs, sp) {
    if (indices.length <= 2) return indices.slice();
    if (indices.every((i) => recs[i].trackLength != null)) {
      return indices.slice().sort((a, b) => recs[a].trackLength - recs[b].trackLength);
    }
    const cx = indices.reduce((s, i) => s + pts[i][0], 0) / indices.length;
    const cy = indices.reduce((s, i) => s + pts[i][1], 0) / indices.length;
    const cz = indices.reduce((s, i) => s + pts[i][2], 0) / indices.length;
    let start = indices[0], bestD = -1;
    for (const i of indices) {
      const d = _distNm(pts[i], [cx, cy, cz], sp);
      if (d > bestD) { bestD = d; start = i; }
    }
    const rem = new Set(indices);
    const ordered = [start];
    rem.delete(start);
    while (rem.size) {
      const cur = ordered[ordered.length - 1];
      let nxt = -1, minD = Infinity;
      for (const j of rem) {
        const d = _distNm(pts[cur], pts[j], sp);
        if (d < minD) { minD = d; nxt = j; }
      }
      ordered.push(nxt);
      rem.delete(nxt);
    }
    return ordered;
  }

  function analyzeFilamentPoses(silent = false) {
    if (!obj || obj.type !== 0 || !obj.items.length) {
      if (!silent) statusEl.textContent = "Select a Particle object (sampled or imported from RELION-5).";
      return null;
    }
    const maxSpacing = Math.max(0.5, $("#filCleanSpacing").valueAsNumber || 12);
    const maxAngle = Math.max(5, Math.min(89, $("#filCleanAngle").valueAsNumber || 35));
    const minLen = Math.max(1, Math.round($("#filCleanMinLen").valueAsNumber || 3));
    const cosTol = Math.cos((maxAngle * Math.PI) / 180);
    const sp = annSpacing();
    const pts = obj.items.map((it) => it[0]);
    const recs = Runtime.identify(obj).records;
    const rawTubes = _groupIntoTubes(obj, maxSpacing, sp);

    const counts = { tubes: 0, valid: 0, flipped: 0, misaligned: 0, isolated: 0, unknown: 0 };
    for (const r of recs) r.cleanStatus = "isolated";

    for (const comp of rawTubes) {
      if (comp.length < minLen) {
        for (const idx of comp) { recs[idx].cleanStatus = "isolated"; counts.isolated++; }
        continue;
      }
      counts.tubes++;
      const chain = _orderChain(comp, pts, recs, sp);
      const tangents = chain.map((idx, pos) => {
        const prev = chain[Math.max(0, pos - 1)];
        const next = chain[Math.min(chain.length - 1, pos + 1)];
        return _unit([(pts[next][0] - pts[prev][0]) * sp[0], (pts[next][1] - pts[prev][1]) * sp[1], (pts[next][2] - pts[prev][2]) * sp[2]]);
      });
      let posVotes = 0, negVotes = 0;
      chain.forEach((idx, pos) => {
        const ax = _particleAxis(recs[idx], sp);
        if (!ax) return;
        const dp = _dot(ax, tangents[pos]);
        if (dp >= cosTol) posVotes++;
        else if (dp <= -cosTol) negVotes++;
      });
      const sign = negVotes > posVotes ? -1 : 1;

      chain.forEach((idx, pos) => {
        const r = recs[idx];
        let nearDist = Infinity;
        if (pos > 0) nearDist = Math.min(nearDist, _distNm(pts[idx], pts[chain[pos - 1]], sp));
        if (pos < chain.length - 1) nearDist = Math.min(nearDist, _distNm(pts[idx], pts[chain[pos + 1]], sp));
        if (nearDist > maxSpacing) {
          r.cleanStatus = "isolated";
          counts.isolated++;
          return;
        }
        const ax = _particleAxis(r, sp);
        const expected = tangents[pos].map((v) => v * sign);
        if (!ax || Math.hypot(...expected)<1e-9) {
          r.cleanStatus = "unknown";
          counts.unknown++;
          return;
        }
        const dp = _dot(ax, expected);
        if (dp >= cosTol) {
          r.cleanStatus = "valid";
          counts.valid++;
        } else if (dp <= -cosTol) {
          r.cleanStatus = "flipped";
          counts.flipped++;
        } else {
          r.cleanStatus = "misaligned";
          counts.misaligned++;
        }
      });
    }

    statusEl.innerHTML =
      `${counts.tubes} tube(s) · <span class="fcOk">${counts.valid} valid</span> · ` +
      `<span class="fcFlip">${counts.flipped} flipped</span> · ` +
      `<span class="fcBad">${counts.misaligned} misaligned · ${counts.isolated} isolated</span> · ${counts.unknown} unknown`;
    modUpdate();
    return counts;
  }

  for(const id of ["filCleanSpacing","filCleanAngle","filCleanMinLen"]){
    $("#"+id).oninput=()=>{statusEl.textContent="Parameters changed. Actions will recalculate."};
  }
  $("#filSelect").onclick=()=>{
    if(!analyzeFilamentPoses(false))return;
    selectCandidates(obj.records.map((r,i)=>r.cleanStatus===$("#filFilter").value?i:-1).filter(i=>i>=0));
  };
  $("#filCleanAnalyze").onclick = () => analyzeFilamentPoses(false);

  $("#filCleanFixFlip").onclick = () => {
    if (!obj || obj.type !== 0 || obj.locked) return;
    const recs = Runtime.identify(obj).records;
    if (!analyzeFilamentPoses(true)) return;
    const flipped = recs.filter((r) => r.cleanStatus === "flipped");
    if (!flipped.length) {
      statusEl.textContent = "No flipped-polarity particles detected.";
      return;
    }
    modRemember();
    for (const r of flipped) {
      if (r.tail && r.head) [r.tail, r.head] = [r.head, r.tail];
      if (r.tangent && Math.hypot(...r.tangent)>1e-9) r.tangent = r.tangent.map((v) => -v);
      if (r.rel) delete r.rel;
      r.cleanStatus = "valid";
    }
    analyzeFilamentPoses(false);
    modelStatus.textContent = "Auto-fixed polarity on " + flipped.length + " flipped particle(s).";
  };

  $("#filCleanReject").onclick = () => {
    if (!obj || obj.type !== 0 || obj.locked) return;
    const recs = Runtime.identify(obj).records;
    if (!analyzeFilamentPoses(true)) return;
    modRemember();
    let acc = 0, rej = 0;
    for (const r of recs) {
      if (r.cleanStatus === "valid") { r.qc = "Accepted"; acc++; }
      else if (r.cleanStatus === "misaligned" || r.cleanStatus === "isolated") { r.qc = "Rejected"; rej++; }
      else if (["unknown","flipped"].includes(r.cleanStatus)) { r.qc = "Uncertain"; }
    }
    modUpdate();
    modelStatus.textContent = `QC updated: ${acc} Accepted, ${rej} Rejected. Select "Accepted" in RELION filter to export clean STAR.`;
  };

  $("#filCleanDelete").onclick = () => {
    if (!obj || obj.type !== 0 || obj.locked) return;
    const recs = Runtime.identify(obj).records;
    if (!analyzeFilamentPoses(true)) return;
    const bad = [];
    recs.forEach((r, i) => {
      if (r.cleanStatus === "misaligned" || r.cleanStatus === "isolated") bad.push({ o: obj, i });
    });
    if (!bad.length) {
      statusEl.textContent = "No misaligned or isolated particles to delete.";
      return;
    }
    if (!confirm("Remove "+bad.length+" misaligned or isolated particles from this object?"))return;
    modRemember();
    removeEntries(bad);
    modChoose(obj,-1,false);
    analyzeFilamentPoses(false);
    modelStatus.textContent = `Removed ${bad.length} bad particle(s) (Ctrl+Z to undo).`;
  };
})();
