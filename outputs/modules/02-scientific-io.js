// Browser classic script and DOM-free Node entry point. No global workspace access.
const ScientificIO=(()=>{
  const rad = Math.PI / 180, xyz = ["X", "Y", "Z"], abc = ["Rot", "Tilt", "Psi"];
  const mul = (v, s) => v.map((x) => x * s), dot = (v, w) => v.reduce((s, x, i) => s + x * w[i], 0);
  const add = (a, b) => a.map((x, i) => x + b[i]), sub = (a, b) => a.map((x, i) => x - b[i]);
  const cross = ([a, b, c], [d, e, f]) => [
    b * f - c * e,
    c * d - a * f,
    a * e - b * d
  ];
  function unit(v) {
    const n = Math.hypot(...v);
    if (!Number.isFinite(n) || n < 1e-7)
      throw Error("Choose distinct, non-collinear points");
    return mul(v, 1 / n);
  }
  function relMatrix([r, t, p]) {
    const [a, b, c] = [r, t, p].map((v) => Math.cos(v * rad)), [d, e, f] = [r, t, p].map((v) => Math.sin(v * rad));
    return [
      [c * b * a - f * d, -f * b * a - c * d, e * a],
      [c * b * d + f * a, -f * b * d + c * a, e * d],
      [-c * e, f * e, b]
    ];
  }
  function relAngles([x, y, z]) {
    const s = Math.hypot(z[0], z[1]);
    return [
      s < 1e-10 ? 0 : Math.atan2(y[2], x[2]),
      Math.atan2(s, z[2]),
      s < 1e-10 ? Math.atan2(y[0], y[1]) : Math.atan2(z[1], -z[0])
    ].map((v) => {
      const degrees = v / rad;
      return degrees.toFixed(9) === "-180.000000000" ? 180 : degrees;
    });
  }
  function relApply(m, p) {
    return p.map(
      (_, i) => dot(
        m.map((a) => a[i]),
        p
      )
    );
  }
  const product = (a, b) => b.map((v) => relApply(a, v));
  function relFrame(r, spacing, roll = 0, flip = false) {
    if (!r.tail) return null;
    const physical = (v) => v.map((x2, i) => x2 * spacing[i]);
    const z = unit(physical(sub(flip ? r.tail : r.head, flip ? r.head : r.tail)));
    const ref = r.side ? physical(sub(r.side, r.tail)) : Math.abs(z[2]) > 0.999999 ? [1, 0, 0] : [0, 0, 1];
    const y = unit(cross(z, ref)), x = cross(y, z);
    const u = add(mul(x, Math.cos(roll * rad)), mul(y, Math.sin(roll * rad)));
    return [u, cross(z, u), z];
  }
  function num(v) {
    if (v == null || !String(v).trim() || !Number.isFinite(+v))
      throw Error("Invalid or missing STAR number: " + String(v).slice(0, 32));
    return +v;
  }
  function triple(row, keys) {
    return keys.some((k) => k in row) ? keys.map((k) => num(row[k])) : null;
  }
  function relParse(text) {
    // Preserve source and character ranges. Comments, whitespace, scalar
    // fields and unsupported blocks stay untouched during numeric edits.
    const words=[], blocks=[], loops=[];
    const token=/^;[^\n]*\n[\s\S]*?^;(?=\s|$)|#[^\n]*|'[^\n]*?'(?=\s|$)|"[^\n]*?"(?=\s|$)|[^\s]+/gm;
    for(const m of text.matchAll(token)){
      const raw=m[0],start=m.index,end=start+raw.length;
      if(raw.startsWith('#'))continue;
      const quoted=/^['";]/.test(raw);
      if(quoted&&(raw.length<2||raw.at(-1)!==raw[0]))throw Error('Bad STAR quote');
      words.push({v:quoted?raw.slice(1,-1):raw,key:quoted?'':raw,raw,start,end});
      if(!quoted&&/^data_/i.test(raw))blocks.push({name:raw,start});
    }
    const meta = [], rows = [], refs = [];
    const control = (i) => i >= words.length || /^(?:_|data_|loop_|stop_)/i.test(words[i].key);
    for (let i = 0; i < words.length; ) {
      const token = words[i++].key;
      if (/^_rlnTomo(Particles|Tomograms)File$/i.test(token)) {
        refs.push(words[i++]?.v);
        continue;
      }
      if (!/^loop_$/i.test(token)) continue;
      const keys = [];
      while (words[i]?.key.startsWith("_"))
        keys.push(words[i++].key.replace(/^_rln/, ""));
      if (!keys.length || new Set(keys).size !== keys.length)
        throw Error("Bad STAR labels");
      const particle = keys.includes("CenteredCoordinateXAngst") || keys.includes("CoordinateX");
      const global = keys.includes("TomoName") && keys.includes("TomoSizeX");
      const columns=words.slice(i-keys.length,i).map(w=>w.raw);
      loops.push({columns,start:words[i-keys.length-1].start});
      while (!control(i)) {
        const start=i;
        const o = /* @__PURE__ */ Object.create(null);
        for (const k of keys) {
          if (control(i) && !words[i]?.key.startsWith("_"))
            throw Error("Incomplete STAR row");
          o[k] = words[i++].v;
        }
        if (global) {
          meta.push({
            name: o.TomoName,
            size: triple(
              o,
              xyz.map((x) => "TomoSize" + x)
            ),
            pixel: num(o.TomoTiltSeriesPixelSize),
            bin: o.TomoTomogramBinning ? num(o.TomoTomogramBinning) : null,
            files: Object.keys(o).filter(
              (k) => /^Tomo(ReconstructedTomogram|DenoisedTomogram)/.test(k)
            ).map((k) => o[k])
          });
        }
        if (!particle) continue;
        const centered = "CenteredCoordinateXAngst" in o;
        const name = o.TomoName || o.MicrographName;
        if (!name || ["?", "."].includes(name))
          throw Error("Missing tomogram name");
        const pos = triple(
          o,
          xyz.map(
            (x) => centered ? "CenteredCoordinate" + x + "Angst" : "Coordinate" + x
          )
        );
        const a = triple(
          o,
          abc.map((x) => "TomoSubtomogram" + x)
        ), b = triple(
          o,
          abc.map((x) => "Angle" + x)
        );
        const origin = xyz.map((x) => num(o["Origin" + x + "Angst"] ?? 0)), px = xyz.map((x) => num(o["Origin" + x] ?? 0));
        if (centered && px.some(Boolean))
          throw Error("Use Angstrom origins for RELION 5");
        const cells=words.slice(start,i);
        rows.push({
          index:rows.length,columns,cells,
          rawRow:Object.fromEntries(columns.map((k,j)=>[k,cells[j].raw])),
          pixel:Number(o.TomoTiltSeriesPixelSize??o.DetectorPixelSize)||null,
          tiltPrior:o.AngleTiltPrior,psiPrior:o.AnglePsiPrior,
          name,
          pos,
          centered,
          a,
          b,
          origin,
          px,
          cls: num(o.ClassNumber ?? 1),
          id: o.TomoParticleName || o.ImageName,
          tubeId: o.HelicalTubeID != null ? num(o.HelicalTubeID) : null,
          trackLength: o.HelicalTrackLengthAngst != null ? num(o.HelicalTrackLengthAngst) : null
        });
      }
    }
    return { meta, rows, refs, text, blocks, loops };
  }
  const relStem = (s) => s.split(/[\\/]/).pop().replace(/\.(mrcs?|rec|map|st)$/i, "");
  function relMatch(file, meta) {
    const stem = relStem(file).toLowerCase();
    const exact = meta.filter(
      (m) => [m.name, ...m.files || []].some((n) => relStem(n).toLowerCase() === stem)
    );
    const match = exact.length ? exact : meta.filter((m) => {
      const n = relStem(m.name).toLowerCase();
      return n.length >= 3 && (" " + stem + " ").split(n).some(
        (part, i, all) => i > 0 && /[^a-z0-9]$/.test(all[i - 1]) && /^[^a-z0-9]/.test(part)
      );
    });
    if (match.length > 1) throw Error("Ambiguous match: " + file);
    return match[0];
  }
  function relGrid({
    dims,
    spacing,
    name,
    bin,
    pixel,
    size,
    offset = [0, 0, 0],
    sign = [1, 1, 1],
    out = 1,
    confirmed = false
  }) {
    const steps = [bin, pixel, out, ...size, ...dims];
    if (!name.trim() || [size, dims, spacing, offset, sign].some((v) => v.length !== 3) || !size.every(Number.isInteger) || steps.some((x) => !Number.isFinite(x) || x <= 0) || !offset.every(Number.isFinite) || !sign.every((x) => Math.abs(x) === 1))
      throw Error("Check name, binning, dimensions and pixel size");
    if (!confirmed && (dims.some((x, i) => Math.abs(x * bin - size[i]) > 1e-3) || spacing.some((x) => !(x > 0) || Math.abs(x / (pixel * bin) - 1) > 5e-3)))
      throw Error(
        name + ": grid mismatch. Check crop, pixel size and flips, then confirm mapping."
      );
    const point = (p, inverse) => p.map((x, k) => {
      const origin = offset[k] + (sign[k] < 0 ? (dims[k] - 1) * bin : 0);
      return inverse ? (x - origin) * sign[k] / bin : origin + sign[k] * x * bin;
    });
    const transform = (m) => m.map(
      (u, j) => u.map(
        (x, i) => x * sign[i] * (j === 1 ? sign[0] * sign[1] * sign[2] : 1)
      )
    );
    return {
      name,
      step: pixel * bin, outStep:pixel*out, pixel, out, size, dims,
      transform,
      encode: (p, v) => {
        const q = point(p, false);
        if (q.some(
          (x, i) => !Number.isFinite(x) || x < -0.500001 || x > size[i] - 0.499999
        ))
          throw Error(name + ": outside bin-1 grid. Check crop and offset.");
        return q.map((x, i) => v === 5 ? (x - size[i] / 2) * pixel : x / out);
      },
      decode: (row) => {
        const A = relMatrix(row.a || [0, 0, 0]);
        const shift = relApply(A, row.origin);
        const q = row.pos.map(
          (x, i) => row.centered ? (x - shift[i]) / pixel + size[i] / 2 : (x - row.px[i]) * out - shift[i] / pixel
        );
        const center = point(q, true);
        if (center.some((x, i) => x < -0.500001 || x > dims[i] - 0.499999))
          throw Error(
            name + ": particle outside grid. Check origin and binning."
          );
        const r = {};
        if (row.a || row.b) {
          const M = product(A, relMatrix(row.b || [0, 0, 0])), [x, , z] = transform(M);
          Object.assign(r, {
            tail: sub(center, mul(z, 4)),
            head: add(center, mul(z, 4)),
            side: add(center, mul(x, 4)),
            rel: { a: row.a, b: row.b }
          });
        }
        if (row.tubeId != null) r.tubeId = row.tubeId;
        if (row.trackLength != null) r.trackLength = row.trackLength;
        return { center, r };
      }
    };
  }
  function relWrite(rows, v, quote) {
    if (!rows.length) throw Error("No particles match the selection");
    const directed = !!rows[0].frame;
    const keys = [
      v === 5 ? "TomoName" : "MicrographName",
      ...xyz.map(
        (x) => v === 5 ? "CenteredCoordinate" + x + "Angst" : "Coordinate" + x
      ),
      "ClassNumber"
    ];
    const hasTube = rows.some((r) => r.tubeId != null);
    if (directed)
      keys.push(
        ...v === 5 ? abc.map((k) => "TomoSubtomogram" + k) : [],
        ...abc.map((k) => "Angle" + k)
      );
    if (hasTube) {
      keys.push("HelicalTubeID", "HelicalTrackLengthAngst");
      if (directed) keys.push("AngleTiltPrior", "AnglePsiPrior");
    }
    const lines = [
      v === 5 ? "data_particles" : "data_",
      "",
      "loop_",
      ...keys.map((k, i) => "_rln" + k + " #" + (i + 1))
    ];
    for (const { name, pos, frame, cls, rel, tubeId, trackLength } of rows) {
      if (!!frame !== directed)
        throw Error("Separate undirected particles before writing STAR");
      const values = [...pos, cls];
      let ang = null;
      if (frame) {
        const zero = [0, 0, 0], a = rel?.a || zero, b = rel?.b || zero;
        const keep = rel && product(relMatrix(a), relMatrix(b)).flat().every((x, i) => Math.abs(x - frame.flat()[i]) < 1e-8);
        ang = keep ? b : relAngles(frame);
        values.push(
          ...v === 5 ? keep ? [...a, ...b] : [...ang, ...zero] : ang
        );
      }
      if (hasTube) {
        values.push(tubeId ?? 1, trackLength ?? 0);
        if (directed) {
          const prior = ang || [0, 0, 0];
          values.push(prior[1], prior[2]);
        }
      }
      lines.push(
        [quote(name), ...values.map((n) => Number(num(n).toFixed(9)))].join(" ")
      );
    }
    return lines.join("\n") + "\n";
  }

  function patchStar(doc, changes) {
    const edits=[];
    let deleted=0,coordinates=0,angles=0;
    for(const row of doc.rows){
      if(!changes.has(row.index))continue;
      const patch=changes.get(row.index);
      if(patch===null){
        deleted++;
        for(const cell of row.cells)edits.push([cell.start,cell.end,'']);
        continue;
      }
      let moved=false,turned=false;
      for(const [k,n] of Object.entries(patch)){
        const cell=row.cells[row.columns.indexOf('_rln'+k)];
        if(!cell||!Number.isFinite(n))throw Error('Cannot patch '+k+' in source STAR');
        if(Math.abs(Number(cell.v)-n)<=1e-9)continue;
        if(/Angle|Subtomogram/.test(k))turned=true;
        else moved=true;
        edits.push([cell.start,cell.end,String(+n.toFixed(12))]);
      }
      if(moved)coordinates++;
      if(turned)angles++;
    }
    let end=0;
    const parts=[];
    for(const [i,j,v] of edits.sort((a,b)=>a[0]-b[0])){
      parts.push(doc.text.slice(end,i),v);end=j;
    }
    parts.push(doc.text.slice(end));
    return {text:parts.join(''),deleted,coordinates,angles};
  }
  const zero=[0,0,0];
  const transpose=m=>m.map((_,i)=>m.map(x=>x[i]));
  const combined=r=>product(relMatrix(r.a||zero),relMatrix(r.b||zero));
  const equalFrame=(a,b)=>a.flat().every((n,i)=>Math.abs(n-b.flat()[i])<1e-9);
  // Column basis. Leave the extraction rotation A fixed whenever B exists.
  function decompose(r,frame){
    if(equalFrame(combined(r),frame))return {a:r.a,b:r.b};
    if(r.b)return {a:r.a,b:relAngles(product(transpose(relMatrix(r.a||zero)),frame))};
    if(r.a)return {a:relAngles(frame),b:r.b};
    throw Error('The original STAR has no pose columns. Export a new table.');
  }
  function flipRecord(r){
    const out={...r};
    if(r.tail&&r.head){out.head=r.tail.slice();out.tail=r.head.slice()}
    if(r.tangent)out.tangent=mul(r.tangent,-1);
    if(r.rel){
      const [x,y,z]=combined(r.rel);
      out.beforeFlip=structuredClone(r.rel);
      out.rel={...r.rel,...decompose(r.rel,[x,mul(y,-1),mul(z,-1)])};
    }
    return out;
  }
  // Input centers are in the picking grid, frames in the source STAR basis.
  function patchParticles(doc,selected,{bake=false}={}){
    const changes=new Map(doc.rows.map(row=>[row.index,null]));
    for(const {index,grid,center,frame} of selected){
      const row=doc.rows[index];
      if(!row||changes.get(index)!==null)throw Error('Missing or duplicate source row');
      if(row.name!==grid.name)throw Error('Source mapping changed. Check the STAR name.');
      const patch={},put=(names,values)=>names.forEach((k,i)=>patch[k]=values[i]);
      const restored=grid.decode(row);
      const oldA=relMatrix(row.a||zero);
      let A=oldA;
      if(frame){
        const angles=decompose(row,frame);
        if(angles.a){put(abc.map(k=>'TomoSubtomogram'+k),angles.a);A=relMatrix(angles.a)}
        if(angles.b)put(abc.map(k=>'Angle'+k),angles.b);
      }else if(row.a||row.b)throw Error('Orientation was removed. Export a new table.');
      const v=row.centered?5:3;
      const pos=grid.encode(center,v),delta=sub(pos,grid.encode(restored.center,v));
      const keys=xyz.map(k=>row.centered?'CenteredCoordinate'+k+'Angst':'Coordinate'+k);
      const origins=xyz.map(k=>'Origin'+k+'Angst'),px=xyz.map(k=>'Origin'+k);
      const has=k=>row.columns.includes('_rln'+k);
      if(bake){
        put(keys,pos);
        for(const k of origins.concat(px))if(has(k))patch[k]=0;
      }else if(origins.every(has)){
        const shift=sub(relApply(oldA,row.origin),mul(delta,row.centered?1:grid.outStep));
        put(origins,relApply(transpose(A),shift));
      }else if(!row.centered&&px.every(has))put(px,sub(row.px,delta));
      else if(delta.some(n=>Math.abs(n)>1e-9))put(keys,add(row.pos,delta));
      changes.set(index,patch);
    }
    return patchStar(doc,changes);
  }
  return {combined,flipRecord,patchParticles,relFrame,relWrite,relParse,relStem,relMatch,relMatrix,relAngles,relApply,relGrid,patchStar};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ScientificIO;
