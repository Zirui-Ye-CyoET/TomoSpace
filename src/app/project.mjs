export function packSession(root, { views, oblique, segEncode }) {
  const ids = new Map(),
    nodes = [],
    skip = new Set([
      "paintUndo",
      "managerUndo",
      "modHistory",
      "undo",
      "measureUndo",
    ]);
  function link(x) {
    if (typeof x === "number" && !Number.isFinite(x)) return String(x);
    if (x == null || typeof x !== "object") return x;
    if (ids.has(x)) return [ids.get(x)];
    const n = nodes.length;
    ids.set(x, n);
    nodes.push(null);
    if (views.includes(x) || x === oblique)
      nodes[n] = ["plane", views.indexOf(x)];
    else if (ArrayBuffer.isView(x) && x.BYTES_PER_ELEMENT)
      nodes[n] = [
        x.constructor.name,
        segEncode(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)),
      ];
    else if (x instanceof Set) nodes[n] = ["set", Array.from(x, link)];
    else if (Array.isArray(x)) nodes[n] = ["list", x.map(link)];
    else {
      if (![Object.prototype, null].includes(Object.getPrototypeOf(x)))
        throw Error("Unsupported project field · " + x.constructor.name);
      nodes[n] = [
        "obj",
        Object.entries(x)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [
            k,
            link(skip.has(k) ? [] : k === "autoName" ? "" : v),
          ]),
      ];
    }
    return [n];
  }
  link(root);
  return nodes;
}
export function unpackSession(nodes, { views, oblique, displayFields }) {
  const typed = {
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    Int8Array,
    Int16Array,
    Int32Array,
  };
  const bad = () => {
    throw Error("Invalid project data");
  };
  if (!Array.isArray(nodes) || nodes.length > 5000000) bad();
  const table = nodes.map(([k, x]) => {
    if (k === "obj") return {};
    if (k === "set") return new Set();
    if (k === "list") return [];
    if (k === "plane") return x === -1 ? oblique : views[x] || bad();
    if (!Object.hasOwn(typed, k)) bad();
    const bytes = atob(x),
      out = new Uint8Array(bytes.length);
    for (let i = 0; i < out.length; i++) out[i] = bytes.charCodeAt(i);
    return new typed[k](out.buffer);
  });
  function get(v) {
    if (v === null || typeof v !== "object") return v;
    if (!Array.isArray(v) || v.length !== 1 || !Number.isInteger(v[0])) bad();
    return table[v[0]] ?? bad();
  }
  nodes.forEach(([k, x], i) => {
    if (k === "obj")
      for (const [name, v] of x) {
        if (
          typeof name !== "string" ||
          ["constructor", "prototype", "__proto__"].includes(name)
        )
          bad();
        table[i][name] = get(v);
      }
    if (k === "list") for (const v of x) table[i].push(get(v));
    if (k === "set") for (const v of x) table[i].add(get(v));
  });
  const doc = table[0];
  if (
    !Number.isSafeInteger(doc?.layerSerial) ||
    !Number.isSafeInteger(doc?.sequence) ||
    !Number.isInteger(doc.active)
  )
    bad();
  if (
    !Array.isArray(doc.entries) ||
    !doc.entries[doc.active] ||
    (!doc.entries[doc.active].state && !doc.reviewOnly && !doc.entries[doc.active].savedGrids?.some(([name,x])=>name===doc.entries[doc.active].versionKey&&x.state))
  )
    bad();
  const grids=[]
  for(const entry of doc.entries){
    if(entry.savedGrids!=null&&!Array.isArray(entry.savedGrids))bad()
    for(const [key,x] of entry.savedGrids||[]){
      if(typeof key!=="string"||!x)bad()
      grids.push({hash:entry.hash,name:key,state:x.state})
    }
  }
  for (const { hash, name, state: s } of [...doc.entries,...grids]) {
    if (typeof name !== "string" || !/^[a-f0-9]{64}$/.test(hash)) bad();
    if (!s) continue;
    if (
      !s.imageStack?.includes(s.currentImage) ||
      !s.imageStack[0].locked ||
      !s.logbook?.entries?.[s.logbook.pos] ||
      s.planes?.length !== views.length ||
      !views[s.primary] ||
      !views[s.selected] ||
      !Array.isArray(s.R) ||
      s.R.length !== 2 ||
      s.measures.some((m) => !views.includes(m.v) && m.v !== oblique) ||
      ![s.P, s.spacing].every(
        (a) => a?.length === 3 && a.every(Number.isFinite),
      ) ||
      ![s.measures, s.items, s.layers, s.planes, s.folders, s.roiFolders].every(
        Array.isArray,
      )
    )
      bad();
    for (const row of s.imageStack) {
      if (
        !Array.isArray(row.state.marks) ||
        !Array.isArray(row.ancestors) ||
        Object.keys(row.state.controls).some((k) => !displayFields.includes(k))
      )
        bad();
      const seen = new Set();
      for (let t = row.trace; t; t = t.prev) {
        if (seen.has(t)) bad();
        seen.add(t);
      }
    }
  }
  return doc;
}

// Unversioned TSP2 files predate schema tags. Identity-table layout is unchanged.
export function migrateProject(raw, marker) {
  if (raw?.format !== "TomoSpace/2" || marker !== "TSP2" + raw.id + "\n")
    throw Error("Project header mismatch.");
  if (raw.schema !== undefined && raw.schema !== 1)
    throw Error("Unsupported project schema");
  return { ...raw, schema: 1 };
}
