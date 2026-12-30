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
    const meta = [], rows = [], refs = [], optics = new Map();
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
        if (!particle) {
          if(!global && o.OpticsGroup && (o.TomoTiltSeriesPixelSize || o.ImagePixelSize))
            optics.set(o.OpticsGroup, o);
          continue;
        }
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
        if(px.some(Boolean)&&origin.some(Boolean))throw Error('Ambiguous STAR origins in both pixels and Angstroms');
        const cells=words.slice(start,i);
        rows.push({
          index:rows.length,columns,cells,
          rawRow:Object.fromEntries(columns.map((k,j)=>[k,cells[j].raw])),
          group:o.OpticsGroup,
          pixel:pixelField(centered?o.TomoTiltSeriesPixelSize:o.ImagePixelSize??(o.DetectorPixelSize && o.Magnification ? num(o.DetectorPixelSize)*10000/num(o.Magnification):o.DetectorPixelSize)),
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
    for(const row of rows){
      const g=optics.get(row.group);
      row.opticsPixel=pixelField(row.centered?g?.TomoTiltSeriesPixelSize:g?.ImagePixelSize);
      row.pixel??=row.opticsPixel;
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
  function pixelField(value){
    if(value==null)return null;
    if(!(num(value)>0))throw Error('STAR pixel size must be positive');
    return Number(value);
  }
  function checkSampling(name,actual,expected){
    if(!Number.isFinite(expected)||expected<=0||!Number.isFinite(actual)||Math.abs(actual/expected-1)>0.005)
      throw Error(name+': sampling mismatch. Expected '+expected+' Å/px, found '+actual+' Å/px. Check binning and pixel size.');
  }
  const binnedDims=(size,bin)=>size.map((n,i)=>i===2?Math.floor(n/bin):Math.round(n/bin));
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
    allowOutside = false, displayPixel = false, confirmed = false
  }) {
    const steps = [bin, pixel, out, ...size, ...dims];
    if (!name.trim() || [size, dims, spacing, offset, sign].some((v) => v.length !== 3) || !size.every(Number.isInteger) || steps.some((x) => !Number.isFinite(x) || x <= 0) || !offset.every(Number.isFinite) || !sign.every((x) => Math.abs(x) === 1))
      throw Error("Check name, binning, dimensions and pixel size");
    spacing.forEach((x,i)=>checkSampling(name+' ('+xyz[i]+')',x,pixel*bin));
    if(!confirmed&&dims.some((x,i)=>Math.abs(x*bin-size[i])>1e-3))
      throw Error(name+': dimensions differ. Check crop offsets and confirm the crop mapping.');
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
      name, bin,
      step: pixel * bin, outStep:pixel*out, pixel, out, size, dims,
      transform,
      encode: (p, v) => {
        const q = point(p, false);
        if (!q.every(Number.isFinite)||!allowOutside&&q.some(
          (x, i) => !Number.isFinite(x) || x < -0.500001 || x > size[i] - 0.499999
        ))
          throw Error(name + ": outside bin-1 grid. Check crop and offset.");
        return q.map((x, i) => v === 5 ? (x - size[i] / 2) * pixel : x / out);
      },
      decode: (row) => {
        if(row.opticsPixel!=null&&row.centered)checkSampling(name,row.opticsPixel,pixel);
        if(row.pixel!=null)checkSampling(name,row.pixel,row.centered?pixel*(displayPixel?bin:1):pixel*out);
        const A = relMatrix(row.a || [0, 0, 0]);
        const shift = relApply(A, row.origin);
        const q = row.pos.map(
          (x, i) => row.centered ? (x - shift[i]) / pixel + size[i] / 2 : (x - row.px[i]) * out - shift[i] / pixel
        );
        const center = point(q, true);
        const outside=center.some((x,i)=>x<-.500001||x>dims[i]-.499999)||q.some((x,i)=>x<-.500001||x>size[i]-.499999);
        if(!center.every(Number.isFinite)||outside&&!allowOutside)
          throw Error(
            name + ": particle outside grid. Check origin and binning."
          );
        const r = outside?{outsideGrid:true}:{};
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
  function relWrite(rows, v, quote=starValue) {
    // Document overload keeps the original columns. Arrays create a fresh table.
    if(!Array.isArray(rows)&&rows?.loops)return patchParticles(rows,v,typeof quote==='object'?quote:{});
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
    if(hasTube&&rows.some(r=>r.tubeId==null||!Number.isFinite(r.trackLength)))throw Error('Separate helical particles and supply track lengths.');
    if (directed)
      keys.push(
        ...v === 5 ? abc.map((k) => "TomoSubtomogram" + k) : [],
        ...abc.map((k) => "Angle" + k)
      );
    if (hasTube) {
      keys.push("HelicalTubeID", "HelicalTrackLengthAngst");
      if (directed) keys.push("AngleTiltPrior", "AnglePsiPrior");
    }
    const isR5=v===5;
    const optics=isR5&&rows.every(r=>Number.isSafeInteger(r.optics)&&r.optics>0);
    if(isR5)keys.push('ParticleID','TomoParticleName','TomoTiltSeriesPixelSize');
    if(optics)keys.push('OpticsGroup');
    let serial=0;
    const sampling=new Map();
    const lines = [
      ...(isR5?['# version 50001','']:[]),
      v === 5 ? "data_particles" : "data_",
      "",
      "loop_",
      ...keys.map((k, i) => "_rln" + k + " #" + (i + 1))
    ];
    for (const { name, pos, frame, cls, rel, particleName, tubeId, trackLength, grid, pixel, optics:group } of rows) {
      if (!!frame !== directed)
        throw Error("Separate undirected particles before writing STAR");
      const values = [...pos, cls];
      let ang = null;
      if (frame) {
        const zero = [0, 0, 0], a = rel?.a || zero, b = rel?.b || zero;
        const keep = rel && product(relMatrix(a), relMatrix(b)).flat().every((x, i) => Math.abs(x - frame.flat()[i]) < 1e-8);
        ang = keep && (v===5||!rel.a) ? b : relAngles(frame);
        values.push(
          ...v === 5 ? keep ? [...a, ...b] : [...ang, ...zero] : ang
        );
      }
      if (hasTube) {
        values.push(tubeId, trackLength);
        if (directed) {
          const prior = ang || [0, 0, 0];
          values.push(prior[1], prior[2]);
        }
      }
      const fields=[quote(name), ...values.map(n=>Number(num(n).toFixed(9)))];
      if(isR5){
        const step=pixelField(grid?.pixel??pixel);
        if(step===null)throw Error(name+': provide the bin-1 pixel size');
        if(sampling.has(name))checkSampling(name,step,sampling.get(name));
        sampling.set(name,step);
        serial++;
        fields.push(serial,quote(particleName||name+'/'+serial),step);
        if(optics)fields.push(group);
      }
      lines.push(fields.join(' '));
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
    function encodeMod(ctx,models,half=false) {
      const enc = new TextEncoder(), parts = [];
      function block(n) {
        const bytes = new Uint8Array(n), dv = new DataView(bytes.buffer);
        parts.push(bytes);
        return {
          str: (i, len, t) => enc.encodeInto(t, bytes.subarray(i, i + len)),
          int: (i, v) => dv.setInt32(i, v),
          flt: (i, v) => dv.setFloat32(i, v),
          bytes
        };
      }
      const h = block(240), [sx, , sz] = ctx.metric();
      h.str(0, 8, "IMODV1.2");
      h.str(8, 127, ctx.source());
      ctx.D.forEach((n, i) => h.int(136 + i * 4, n));
      h.int(148, models.length);
      h.int(152, 15872);
      h.int(156, 1);
      h.int(160, 1);
      h.int(168, 255);
      h.flt(184, 1);
      h.flt(188, 1);
      h.flt(192, sx > 0 && sz > 0 ? sz / sx : 1);
      h.int(196, models.length ? 0 : -1);
      h.int(200, -1);
      h.int(204, -1);
      h.int(208, 3);
      h.int(212, 128);
      h.flt(216, sx > 0 ? sx : 1);
      h.int(220, sx > 0 ? -10 : 0);
      for (const o of models) {
        const b = block(180);
        b.str(0, 4, "OBJT");
        b.str(4, 63, o.name);
        b.int(132, o.items.length);
        b.int(136, [536, 24, 0][o.type] | (o.shown ? 0 : 2));
        for (let j = 0; j < 3; j++)
          b.flt(
            148 + 4 * j,
            parseInt(o.color.slice(1 + 2 * j, 3 + 2 * j), 16) / 255
          );
        b.int(160, o.type ? 0 : Math.round(o.size));
        b.bytes[164] = 1;
        b.bytes[165] = 3;
        b.bytes[166] = b.bytes[167] = ctx.clamp(Math.round(o.width), 1, 255);
        o.items.forEach((pts, i) => {
          const c = block(20 + 12 * pts.length);
          c.str(0, 4, "CONT");
          c.int(4, pts.length);
          if (pts.some((p) => p[2] !== pts[0][2])) c.int(8, 16);
          pts.forEach(
            (p, j) => p.forEach(
              (n, k) => c.flt(20 + j * 12 + k * 4, n + (k === 2 || !half ? 0 : 0.5))
            )
          );
          const label = enc.encode(o.names[i]), len = Math.ceil((label.length + 1) / 4) * 4, l = block(16 + len);
          l.str(0, 4, "LABL");
          l.int(4, len + 8);
          l.int(12, len);
          l.bytes.set(label, 16);
        });
      }
      block(4).str(0, 4, "IEOF");
      return new Blob(parts, { type: "application/octet-stream" });
    }
    function decodeMod(ctx,buffer,half=false) {
      const d = new DataView(buffer), dec = new TextDecoder(), list = [], notes = /* @__PURE__ */ new Set();
      let pos = 0, o, remaining = 0, last = [], ended = false;
      function take(n) {
        if (n < 0 || pos + n > d.byteLength) throw Error("Truncated IMOD file");
        pos += n;
        return pos - n;
      }
      const int = () => d.getInt32(take(4)), flt = () => d.getFloat32(take(4));
      const str = (n) => dec.decode(new Uint8Array(buffer, take(n), n)).split("\0")[0];
      if (!/^IMODV1\.[12]$/.test(str(8))) throw Error("Unsupported IMOD version");
      take(128);
      const dimensions = [int(), int(), int()], count = int(), flags = int();
      if (!(flags & 1024)) notes.add("Legacy Z");
      take(84);
      while (pos < buffer.byteLength) {
        const tag = str(4);
        if (tag === "IEOF") {
          ended = true;
          break;
        }
        if (tag === "OBJT") {
          if (remaining) throw Error("Missing contours");
          const name = str(64);
          take(64);
          remaining = int();
          const f = int(), type = f & 512 ? 0 : f & 8 ? 1 : 2;
          take(8);
          const color = "#" + [flt(), flt(), flt()].map(
            (n) => ctx.clamp(Math.round(n * 255), 0, 255).toString(16).padStart(2, "0")
          ).join("");
          const radius = int();
          take(2);
          const width = d.getUint8(take(1));
          take(13);
          o = ctx.demoObject(
            name || "Object " + (list.length + 1),
            type,
            color,
            ctx.clamp(radius || 5, 1, 100)
          );
          o.width = ctx.clamp(width || 1, 1, 12);
          o.shown = !(f & 2);
          list.push(o);
          last = [];
        } else if (tag === "CONT") {
          if (!o || remaining-- <= 0) throw Error("Unexpected contour");
          const n = int(), cf = int();
          take(8);
          if (n < 0 || 12 * n > buffer.byteLength - pos)
            throw Error("Invalid point count");
          if (cf & 8 && o.type === 2) notes.add("Open contour in closed object");
          if (!n) notes.add("Empty contours");
          last = [];
          for (let i = 0; i < n; i++) {
            if (!i || !o.type) last.push(ctx.appendInstance(o, true));
            const p = [
              flt() - (half?0.5:0),
              flt() - (half?0.5:0),
              flt() - (!half || flags & 1024 ? 0 : 0.5)
            ];
            o.items[last.at(-1)].push(p);
          }
        } else if (tag === "MESH") {
          const verts = int(), indices = int();
          if (verts < 0 || indices < 0) throw Error("Invalid mesh");
          take(8 + 12 * verts + 4 * indices);
          notes.add("Mesh skipped");
        } else {
          const len = int(), end = pos + len;
          if (len < 0 || end > buffer.byteLength) throw Error("Invalid " + tag);
          if (tag === "LABL" && last.length) {
            const n = int(), text = str(int());
            if (text && last.length === 1) o.names[last[0]] = text;
            for (let j = 0; j < n; j++) {
              const i = int(), label = str(int());
              if (!o.type && label && last[i] != null) o.names[last[i]] = label;
            }
            if (pos > end) throw Error("Invalid label");
          }
          if (tag === "SIZE") notes.add("Object radius only");
          pos = end;
        }
      }
      if (!ended || remaining || count !== list.length)
        throw Error("Incomplete IMOD model");
      if (notes.has("Mesh skipped") && !list.some((x) => x.items.length))
        throw Error("Mesh-only model");
      return {
        format: "TomoSpace.Model",
        version: 1,
        dimensions,
        objects: list,
        notes: [...notes],
        active: 0,
        instance: -1
      };
    }
  function motiveAngles(axis, roll = 0) {
    const [x, y, z] = axis, h = Math.hypot(x, y), n = Math.hypot(h, z);
    if (!n) throw Error("Missing axis");
    const a = h ? Math.atan2(-x, y) : -Math.PI / 2, b = Math.atan2(z, h);
    const c = Math.cos(roll), s = Math.sin(roll), v = Math.cos(b), w = Math.sin(b);
    const u = Math.cos(a), t = Math.sin(a), d = v * c;
    const theta = Math.acos(Math.max(-1, Math.min(1, d)));
    const singular = Math.abs(Math.sin(theta)) < 3e-8;
    const phi = singular ? Math.atan2(Math.sign(d) * (t * c + u * w * s), u * c - t * w * s) : Math.atan2(-v * s, w);
    const psi = singular ? 0 : Math.atan2(u * s + t * w * c, u * w * c - t * s);
    return [phi, psi, theta].map((r) => r * 180 / Math.PI);
  }
  const wrap=x=>((x+180)%360+360)%360-180;
  const peetAngles=([rot,tilt,psi])=>[wrap(90-rot),wrap(-90-psi),tilt];
  const fromPeet=([a,b,t])=>[wrap(90-a),t,wrap(-90-b)];
  const motlHeader="CCC,reserved,reserved,pIndex,wedgeWT,adjCCC,NA,NA,NA,NA,xOffset,yOffset,zOffset,NA,NA,oldClass,EulerZ(1),EulerZ(3),EulerX(2),class";
  function motlRow(i,angles,offset=zero,cls=0){
    const vals=[1,0,0,i,0,0,0,0,0,0,...offset,0,0,0,...peetAngles(angles),cls];
    if(vals.length!==20||!vals.every(Number.isFinite))throw Error('Invalid MOTL values');
    return vals.join(',');
  }
  // Persist physical source geometry separately from editable display handles.
  // Matrices are column bases. Never reapply an import offset to an edited center.
  function nativePose(grid,center,frame,id){
    return {id,tomogram:grid.name,centerA:grid.encode(center,5),
      rotation:frame?grid.transform(frame):null,orientationValid:!!frame};
  }
  function fromNative(grid,pose){
    if(pose.tomogram!==grid.name||pose.orientationValid!==!!pose.rotation)
      throw Error('Inconsistent native particle reference');
    const {center,r}=grid.decode({centered:true,pos:pose.centerA,origin:zero});
    if(pose.rotation){
      const [x,,z]=grid.transform(pose.rotation);
      Object.assign(r,{tail:sub(center,mul(z,4)),head:add(center,mul(z,4)),side:add(center,mul(x,4))});
    }
    return {center,r};
  }
  function importStar(grid,row){
    const {center,r}=grid.decode(row);
    const id=row.tomoParticleName||row.rawRow?._rlnTomoParticleName||row.name+'/'+(row.particleID??row.rawRow?._rlnParticleID??(row.index+1));
    r.sourcePose=nativePose(grid,center,relFrame(r,[1,1,1]),id);
    if(!row.centered)r.sourceBin=grid.out;
    return {center,r};
  }
  function importPeet(grid,points,csv,options={}){
    const rows=csv==null?points.map(center=>({center,r:{}})):readMotl(csv,points,options);
    return rows.map(({center,r},i)=>{
      const b=r.rel?.b??null;
      const pick=grid.decode({centered:false,pos:center,px:zero,origin:zero,b});
      const id=grid.name+'/'+(r.peet?.[3]??i+1);
      pick.r.sourcePose=nativePose(grid,pick.center,relFrame(pick.r,[1,1,1]),id);
      if(r.peet)Object.assign(pick.r,{peet:r.peet,cls:r.cls});
      return pick;
    });
  }
  function readXYZ(text){
    return text.trim().split(/\r?\n/).map(line=>{
      const p=line.trim().split(/[\s,]+/).map(num);
      if(p.length!==3)throw Error('Expected XYZ triples');
      return p;
    });
  }
  function readMotl(text,points,{offsetSign=1}={}){
    const [header,...lines]=text.trim().split(/\r?\n/);
    if(header.split(',').slice(0,20).map(s=>s.trim()).join(',')!==motlHeader||!points.length||points.length!==lines.length)
      throw Error('Expected PEET 20-column header and one row per point');
    const ids=new Set();
    return lines.map(line=>{
      const fields=line.split(',').map(num),id=fields[3];
      if(fields.length!==20||!Number.isSafeInteger(id)||!points[id-1]||ids.has(id))throw Error('Invalid MOTL index or columns');
      ids.add(id);
      const offset=fields.slice(10,13), center=add(points[id-1],mul(offset,offsetSign));
      const b=fromPeet(fields.slice(16,19)),[x,,z]=relMatrix(b);
      return {center,r:{tail:sub(center,mul(z,4)),head:add(center,mul(z,4)),side:add(center,mul(x,4)),
        rel:{a:null,b},peet:fields,cls:fields[19]}};
    });
  }
  function pointModel(points,dims,spacing,half=false){
    const obj={name:'Points',type:0,color:'#00ff00',shown:true,width:1,size:3,items:[points],names:['Points']};
    return encodeMod({D:dims,metric:()=>spacing,source:()=>'TomoSpace',clamp},[obj],half);
  }
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  function readPoints(buffer,half=false,expected=null){
    if(ArrayBuffer.isView(buffer))buffer=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength);
    const model=decodeMod({clamp,demoObject:(name,type)=>({name,type,items:[],names:[]}),appendInstance:o=>o.items.push([])-1},buffer,half);
    if(expected&&expected.some((n,i)=>model.dimensions[i]!==n))
      throw Error('MOD dimensions differ. Check the PEET grid and binning.');
    return model.objects.flatMap(o=>o.items.flat());
  }
  // Convert through the physical center. A raw extraction position and a
  // refined position are intentionally different products.
  function convertPick({grid,row,center,frame,cls,sourceGrid=grid,rec},bake=false){
    const physical=grid.encode(center,3);
    let pos=physical;
    if(row&&!bake){
      const initial=grid.encode(sourceGrid.decode(row).center,3);
      const shift=relApply(relMatrix(row.a||zero),row.origin);
      pos=add(initial,add(mul(shift,1/grid.outStep),mul(row.px,sourceGrid.outStep/grid.outStep)));
    }
    const angles=!frame?null:row?.b&&!row.a&&equalFrame(frame,relMatrix(row.b))?row.b:relAngles(frame);
    return {pos,angles,peet:rec?.peet,offset:sub(pos,physical),pixel:grid.outStep,name:grid.name,cls:cls??row?.cls??1};
  }
  const fmt=x=>String(+num(x).toFixed(10));
  function relion3(rows,quote=starValue){
    if(!rows.length)throw Error('No matching particles');
    const oriented=!!rows[0].angles;
    const shifts=rows.some(r=>r.offset?.some(v=>Math.abs(v)>1e-10));
    const columns=['CoordinateX','CoordinateY','CoordinateZ',...oriented?['AngleRot','AngleTilt','AnglePsi']:[],'DetectorPixelSize','MicrographName','ClassNumber',...shifts?['OriginX','OriginY','OriginZ']:[]];
    return ['data_particles','','loop_',...columns.map((s,i)=>'_rln'+s+' #'+(i+1)),...rows.map(r=>{
      if(!!r.angles!==oriented)throw Error('Choose oriented only or zero angles');
      return [...[...r.pos,...r.angles||[],r.pixel].map(fmt),quote(r.name),fmt(r.cls??1),...shifts?(r.offset||zero).map(fmt):[]].join(' ');
    })].join('\n')+'\n';
  }
  function safeName(name){
    const s=name.replace(/[^a-zA-Z0-9_.-]/g,'_').replace(/^\.+/,'');
    if(!s)throw Error('Set a safe tomogram name');
    return s;
  }
  function peetBundle(rows,grid,{half=false,offsets=false,refined=false}={}){
    if(!rows.length||rows.some(x=>!x.angles))throw Error('PEET requires orientations. Select oriented only or zero angles.');
    const name=safeName(grid.name),prefix=name+'/'+name;
    const text=(f,sep=',')=>rows.map(r=>f(r).map(fmt).join(sep)).join('\n')+'\n';
    if(refined&&!offsets)rows=rows.map(r=>({...r,pos:sub(r.pos,r.offset||zero)}));
    const points=rows.map(r=>r.pos);
    const motive=(r,i)=>{
      const values=motlRow(i+1,r.angles,offsets?r.offset:zero,r.cls).split(',');
      if(r.peet?.length===20)for(const k of [0,1,2,4,5,6,7,8,9,13,14,15])values[k]=fmt(r.peet[k]);
      return values.join(',');
    };
    return [
      [prefix+'.xyz',text(r=>r.pos,' ')],
      [prefix+'.mod',pointModel(points,binnedDims(grid.size,grid.out),Array(3).fill(grid.outStep),half)],
      [prefix+'.csv',[motlHeader,...rows.map(motive)].join('\n')+'\n'],
      [prefix+'_angles.csv',text(r=>r.angles)],
      [prefix+'_coords.csv',text(r=>r.pos)]
    ];
  }
    function starValue(t) {
      if (!t || /[\r\n]/.test(t)) throw Error("Invalid tomogram name");
      if (!/[\s#'"]|^[_;]/.test(t) && !/^(data_|loop_|stop_)/i.test(t)) return t;
      const quote = t.includes("'") ? '"' : "'";
      if (t.includes(quote)) throw Error("Invalid quotes in tomogram name");
      return quote + t + quote;
    }
    function encodeStar(version,objects,D,name,spacing) {
      const centered = version === 5;
      const tomo = starValue(name);
      const cols = [
        centered ? "TomoName" : "MicrographName",
        ...["X", "Y", "Z"].map(
          (axis) => centered ? "CenteredCoordinate" + axis + "Angst" : "Coordinate" + axis
        ),
        "ClassNumber"
      ];
      const lines = [
        centered ? "data_particles" : "data_",
        "",
        "loop_",
        ...cols.map((c, i) => "_rln" + c + " #" + (i + 1))
      ];
      const reserved = new Set(
        objects.map((o) => o.starClass).filter((n) => Number.isSafeInteger(n) && n > 0)
      ), used = /* @__PURE__ */ new Set();
      let next = 1;
      for (const o of objects) {
        if (o.type || o.handoffSource || o.archived || !o.items.length) continue;
        while (reserved.has(next) || used.has(next)) next++;
        const cls = reserved.has(o.starClass) && !used.has(o.starClass) ? o.starClass : next;
        used.add(cls);
        for (const [i,[p]] of o.items.entries()) {
          if(o.records?.[i]?.excluded)continue;
          const xyz2 = p.map(
            (x, i) => centered ? (x - D[i] / 2) * spacing[i] : x
          );
          lines.push(
            [tomo, ...xyz2.map((n) => Number(n.toFixed(8))), cls].join(" ")
          );
        }
      }
      if (!used.size) throw Error("No particles");
      return new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
    }
    function readStar(text,fallback) {
      const words = text.match(/#[^\n]*|'[^'\n]*'|"[^"\n]*"|[^\s]+/g)?.filter((t) => t[0] !== "#") || [];
      const unquote = (t) => /^['"]/.test(t) ? t.slice(1, -1) : t;
      for (let i = 0; i < words.length; i++) {
        if (words[i].toLowerCase() !== "loop_") continue;
        const cols = [];
        while (words[i + 1]?.startsWith("_")) cols.push(words[++i].toLowerCase());
        const index = (name2) => cols.indexOf("_rln" + name2.toLowerCase());
        const centered = index("CenteredCoordinateXAngst") >= 0;
        const axes = ["X", "Y", "Z"].map(
          (k) => index(centered ? "CenteredCoordinate" + k + "Angst" : "Coordinate" + k)
        );
        if (axes.some((k) => k < 0)) continue;
        const name = index("TomoName") >= 0 ? index("TomoName") : index("MicrographName");
        const groups = /* @__PURE__ */ new Map(), cls = index("ClassNumber"), id = index("TomoParticleName");
        let j = i + 1;
        while (j < words.length && !/^(?:data_|loop_|stop_|save_|_)/i.test(words[j])) {
          if (j + cols.length > words.length) throw Error("Truncated STAR row");
          const row = words.slice(j, j + cols.length).map(unquote);
          j += cols.length;
          const tomo = row[name] ?? fallback;
          const xyz2 = axes.map((k) => row[k].trim() ? Number(row[k]) : NaN);
          if (!xyz2.every(Number.isFinite))
            throw Error("Invalid STAR coordinates");
          if (!groups.has(tomo)) groups.set(tomo, []);
          groups.get(tomo).push({ xyz: xyz2, group: row[cls] || "1", id: row[id] });
        }
        if (groups.size) return { groups, centered };
      }
      throw Error("No RELION XYZ particle loop");
    }
  return {binnedDims,nativePose,fromNative,importStar,importPeet,checkSampling,starValue,encodeStar,readStar,convertPick,relion3,peetBundle,safeName,encodeMod,decodeMod,pointModel,readPoints,readXYZ,readMotl,peetAngles,fromPeet,motlRow,motlHeader,motiveAngles,combined,flipRecord,patchParticles,relFrame,relWrite,relParse,relStem,relMatch,relMatrix,relAngles,relApply,relGrid,patchStar};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ScientificIO;
