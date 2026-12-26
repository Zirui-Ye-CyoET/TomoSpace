var Runtime = (function(exports) {
  "use strict";
  function modeLabel(s) {
    return s.model ? s.adding ? "MODEL · ADD" : "MODEL · SELECT" : s.preview ? "PREVIEW" : s.contour || (s.paint ? "PAINT" : s.measure ? "MEASURE" : s.draw ? "ROI · DRAW" : s.draft ? "ROI · DRAFT" : s.slice ? "SLICER" : s.crop ? "VIRTUAL CROP" : "NAVIGATE");
  }
  class ToolManager {
    constructor(host) {
      this.host = host;
      for (const capture of [true, false]) {
        const handlers = /* @__PURE__ */ new Map();
        this.groups.set(capture, handlers);
        host.addEventListener(
          "keydown",
          (e) => {
            if (e.isComposing || host.document?.getElementById("workspaceWelcome") || host.document?.getElementById("annDialog")?.hasAttribute("open") || host.document?.getElementById("library")?.hasAttribute("open"))
              return;
            for (const callback of handlers.values()) {
              callback(e);
              if (e.cancelBubble) break;
            }
          },
          capture
        );
      }
    }
    host;
    groups = /* @__PURE__ */ new Map();
    shortcut(name, callback, capture = false) {
      const handlers = this.groups.get(capture);
      if (handlers.has(name)) throw Error("Duplicate shortcut group " + name);
      handlers.set(name, callback);
      return () => handlers.delete(name);
    }
    panel(root, id) {
      for (const p of root.querySelectorAll(
        "aside > details:not(#adjust)"
      ))
        p.open = p.id === id;
      root.querySelector("#adjust").open = root.querySelector("#pinImage").checked || !id;
    }
  }
  class Workspace {
    project = new ProjectState();
    tomos = [];
    tools;
    previews;
    constructor(host, memory) {
      this.tools = new ToolManager(host);
      this.previews = new PreviewTasks(
        Math.min(1024, (memory || 4) * 128) * 2 ** 20
      );
    }
  }
  class PreviewTasks {
    constructor(budget) {
      this.budget = budget;
    }
    budget;
    controller;
    begin() {
      this.controller?.abort();
      return this.controller = new AbortController();
    }
    share(count) {
      return Math.floor(this.budget / Math.max(1, count));
    }
    retain(tile, limit) {
      if (tile.stack && tile.stack.bytes > limit) tile.stack = null;
    }
    queue(signal, cost, load) {
      const pending = [], running = /* @__PURE__ */ new Map();
      function pump() {
        while (!signal.aborted && pending.length && running.size < 2) {
          const task = pending[0], size = cost(task);
          if (running.size && size + [...running.values()][0] > 400 * 1024 ** 2)
            return;
          pending.shift();
          const job = Promise.resolve().then(() => signal.aborted ? void 0 : load(task)).finally(() => {
            running.delete(job);
            pump();
          });
          running.set(job, size);
        }
      }
      signal.addEventListener(
        "abort",
        () => {
          pending.length = 0;
        },
        { once: true }
      );
      return {
        add(task) {
          if (!signal.aborted) {
            pending.push(task);
            pump();
          }
        },
        async drain() {
          while (running.size) await Promise.race(running.keys());
        }
      };
    }
  }
  class ProjectState {
    id = "";
    name = "";
    revision = 0;
    recoveryRevision = -1;
    dirty = false;
    pending = null;
    touch() {
      this.revision++;
      this.dirty = true;
    }
    saved(id, name, revision) {
      this.id = id;
      this.name = name;
      this.dirty = revision !== this.revision;
    }
  }
  const futures = /* @__PURE__ */ new WeakMap();
  function checkpoint(stack, value) {
    futures.delete(stack);
    stack.push(value);
    if (stack.length > 30) stack.shift();
  }
  function stepModel(stack, snapshot, redo) {
    let future = futures.get(stack);
    if (!future) {
      future = [];
      futures.set(stack, future);
    }
    const [from, to] = redo ? [future, stack] : [stack, future];
    if (!from.length) return null;
    to.push(snapshot());
    return from.pop();
  }
  function appendRevision(h, entry, combine) {
    h.entries.splice(h.pos + (combine ? 0 : 1), Infinity, entry);
    if (h.entries.length > 100) h.entries.shift();
    h.pos = h.entries.length - 1;
  }
  function historyDirection(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return 0;
    const key = e.key.toLowerCase();
    return key === "y" || key === "z" && e.shiftKey ? 1 : key === "z" ? -1 : 0;
  }
  const replay = /* @__PURE__ */ new WeakMap();
  function rememberRedo(owner, revision, apply) {
    let entries = replay.get(owner);
    if (!entries || entries.revision !== revision) {
      entries = { revision, steps: [] };
      replay.set(owner, entries);
    }
    entries.steps.push(apply);
    if (entries.steps.length > 100) entries.steps.shift();
  }
  function replayNext(owner, revision) {
    const entries = replay.get(owner);
    if (entries?.revision !== revision) {
      replay.delete(owner);
      return false;
    }
    const apply = entries.steps.pop();
    if (!apply) return false;
    apply();
    return true;
  }
  function toggleRating(review, key, value) {
    const before = review[key];
    const after = before === value ? "" : value;
    checkpoint(ratingStack(review), { key, before, after });
    review[key] = after;
  }
  const ratings = /* @__PURE__ */ new WeakMap();
  function ratingStack(review) {
    if (!ratings.has(review)) ratings.set(review, []);
    return ratings.get(review);
  }
  function stepRating(review, redo) {
    const past = ratingStack(review);
    let future = futures.get(past);
    if (!future) {
      future = [];
      futures.set(past, future);
    }
    const [from, to] = redo ? [future, past] : [past, future];
    const change = from.pop();
    if (!change) return false;
    review[change.key] = redo ? change.after : change.before;
    to.push(change);
    return true;
  }
  function packSession(root, { views, oblique, segEncode }) {
    const ids = /* @__PURE__ */ new Map(), nodes = [], skip = /* @__PURE__ */ new Set([
      "paintUndo",
      "managerUndo",
      "modHistory",
      "undo",
      "measureUndo"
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
          segEncode(new Uint8Array(x.buffer, x.byteOffset, x.byteLength))
        ];
      else if (x instanceof Set) nodes[n] = ["set", Array.from(x, link)];
      else if (Array.isArray(x)) nodes[n] = ["list", x.map(link)];
      else {
        if (![Object.prototype, null].includes(Object.getPrototypeOf(x)))
          throw Error("Unsupported project field · " + x.constructor.name);
        nodes[n] = [
          "obj",
          Object.entries(x).filter(([, v]) => v !== void 0).map(([k, v]) => [
            k,
            link(skip.has(k) ? [] : k === "autoName" ? "" : v)
          ])
        ];
      }
      return [n];
    }
    link(root);
    return nodes;
  }
  function unpackSession(nodes, { views, oblique, displayFields }) {
    const typed = {
      Uint8Array,
      Uint8ClampedArray,
      Uint16Array,
      Uint32Array,
      Float32Array,
      Float64Array,
      Int8Array,
      Int16Array,
      Int32Array
    };
    const bad = () => {
      throw Error("Invalid project data");
    };
    if (!Array.isArray(nodes) || nodes.length > 5e6) bad();
    const table = nodes.map(([k, x]) => {
      if (k === "obj") return {};
      if (k === "set") return /* @__PURE__ */ new Set();
      if (k === "list") return [];
      if (k === "plane") return x === -1 ? oblique : views[x] || bad();
      if (!Object.hasOwn(typed, k)) bad();
      const bytes = atob(x), out = new Uint8Array(bytes.length);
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
          if (typeof name !== "string" || ["constructor", "prototype", "__proto__"].includes(name))
            bad();
          table[i][name] = get(v);
        }
      if (k === "list") for (const v of x) table[i].push(get(v));
      if (k === "set") for (const v of x) table[i].add(get(v));
    });
    const doc = table[0];
    if (!Number.isSafeInteger(doc?.layerSerial) || !Number.isSafeInteger(doc?.sequence) || !Number.isInteger(doc.active))
      bad();
    if (!Array.isArray(doc.entries) || !doc.entries[doc.active] || !doc.entries[doc.active].state && !doc.reviewOnly && !doc.entries[doc.active].savedGrids?.some(([name, x]) => name === doc.entries[doc.active].versionKey && x.state))
      bad();
    const grids = [];
    for (const entry of doc.entries) {
      if (entry.savedGrids != null && !Array.isArray(entry.savedGrids)) bad();
      for (const [key, x] of entry.savedGrids || []) {
        if (typeof key !== "string" || !x) bad();
        grids.push({ hash: entry.hash, name: key, state: x.state });
      }
    }
    for (const { hash, name, state: s } of [...doc.entries, ...grids]) {
      if (typeof name !== "string" || !/^[a-f0-9]{64}$/.test(hash)) bad();
      if (!s) continue;
      if (!s.imageStack?.includes(s.currentImage) || !s.imageStack[0].locked || !s.logbook?.entries?.[s.logbook.pos] || s.planes?.length !== views.length || !views[s.primary] || !views[s.selected] || !Array.isArray(s.R) || s.R.length !== 2 || s.measures.some((m) => !views.includes(m.v) && m.v !== oblique) || ![s.P, s.spacing].every(
        (a) => a?.length === 3 && a.every(Number.isFinite)
      ) || ![s.measures, s.items, s.layers, s.planes, s.folders, s.roiFolders].every(
        Array.isArray
      ))
        bad();
      for (const row of s.imageStack) {
        if (!Array.isArray(row.state.marks) || !Array.isArray(row.ancestors) || Object.keys(row.state.controls).some((k) => !displayFields.includes(k)))
          bad();
        const seen = /* @__PURE__ */ new Set();
        for (let t = row.trace; t; t = t.prev) {
          if (seen.has(t)) bad();
          seen.add(t);
        }
      }
    }
    return doc;
  }
  function migrateProject(raw, marker) {
    if (raw?.format !== "TomoSpace/2" || marker !== "TSP2" + raw.id + "\n")
      throw Error("Project header mismatch.");
    if (raw.schema !== void 0 && raw.schema !== 1)
      throw Error("Unsupported project schema");
    return { ...raw, schema: 1 };
  }
  function sliceBasis(angles) {
    const [x, y, z] = angles.map((a) => a * Math.PI / 180);
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    return [
      [cy * cz, -cy * sz, sy],
      [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
      [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]
    ].map((row) => row.map((n) => Math.abs(n) < 1e-14 ? 0 : n));
  }
  function camera(v, w, h, lo, hi, units, angle, elevation) {
    const span = Math.hypot(...hi.map((n, i) => (n - lo[i]) * units[i]));
    const m = v.zoom ?? Math.max(1, Math.min(w, h) - 20) / span;
    v.fit = Math.max(1, Math.min(w, h) - 20) / span;
    const c = Math.cos(angle), s = Math.sin(angle), ce = Math.cos(elevation), se = Math.sin(elevation);
    const right = [c, -s, 0], down = [-s * se, -c * se, -ce], toward = [-s * ce, -c * ce, se];
    const basis = v.basis = units.map((u, i) => [
      m * u * right[i],
      m * u * down[i]
    ]);
    const proj = (p) => {
      let x = w / 2 + v.pan[0], y = h / 2 + v.pan[1], z = 0;
      for (let i = 0; i < 3; i++) {
        const t = p[i] - (lo[i] + hi[i]) / 2;
        x += t * basis[i][0];
        y += t * basis[i][1];
        z += t * units[i] * toward[i] / span;
      }
      return [x, y, z];
    };
    return { right, down, toward, m, basis, proj };
  }
  function createRenderer({ canvas, options, vertex, fragment, onState }, init) {
    const gl = canvas.getContext("webgl2", options);
    if (!gl) return null;
    const allocated = [];
    let disposed = false;
    function track(resource, release) {
      if (!resource) throw Error("WebGL allocation failed");
      allocated.push(() => gl[release](resource));
      return resource;
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      canvas.onwebglcontextlost = canvas.onwebglcontextrestored = null;
      if (!gl.isContextLost()) {
        gl.useProgram(null);
        for (const free of allocated.reverse()) free();
      }
      allocated.length = 0;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    try {
      const program = track(gl.createProgram(), "deleteProgram");
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment]
      ]) {
        const shader = gl.createShader(type);
        if (!shader) throw Error("Shader allocation failed");
        try {
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
            throw Error(gl.getShaderInfoLog(shader));
          gl.attachShader(program, shader);
        } finally {
          gl.deleteShader(shader);
        }
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const draw = init({
        gl,
        canvas,
        program,
        texture: () => track(gl.createTexture(), "deleteTexture"),
        buffer: () => track(gl.createBuffer(), "deleteBuffer")
      });
      canvas.onwebglcontextlost = (e) => {
        e.preventDefault();
        allocated.length = 0;
        onState(null);
      };
      canvas.onwebglcontextrestored = () => {
        dispose();
        onState(void 0);
      };
      return Object.assign(
        (...args) => {
          if (disposed || gl.isContextLost()) return null;
          return draw(...args);
        },
        { dispose, canvas }
      );
    } catch (err) {
      dispose();
      throw err;
    }
  }
  function planes(canvas, shaders, onState, read) {
    return createRenderer(
      {
        canvas,
        onState,
        options: { alpha: true, antialias: true, depth: true },
        vertex: shaders["plane.vert"],
        fragment: shaders["plane.frag"]
      },
      ({ gl, program, texture, buffer }) => {
        const textures = /* @__PURE__ */ new Map(), limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
        gl.enableVertexAttribArray(1);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        return (g, w, h, faces) => {
          const D = read();
          if (gl.isContextLost() || faces.some((f) => Math.max(f.img.width, f.img.height) > limit))
            return false;
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          gl.viewport(0, 0, w, h);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          for (const f of faces) {
            let slot = textures.get(f.k);
            if (!slot) {
              slot = { texture: texture() };
              textures.set(f.k, slot);
              gl.bindTexture(gl.TEXTURE_2D, slot.texture);
              for (const t of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
                gl.texParameteri(gl.TEXTURE_2D, t, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            }
            gl.bindTexture(gl.TEXTURE_2D, slot.texture);
            if (slot.revision !== f.revision) {
              gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.RGBA,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                f.img
              );
              if (gl.getError() !== gl.NO_ERROR) return false;
              slot.revision = f.revision;
            }
            const vertices = [];
            for (const p of f.corners) {
              const [x, y, z] = f.project(p);
              vertices.push(
                x * 2 / w - 1,
                1 - y * 2 / h,
                -z,
                p[f.i] / D[f.i],
                1 - p[f.j] / D[f.j]
              );
            }
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array(vertices),
              gl.STREAM_DRAW
            );
            gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
          }
          g.drawImage(canvas, 0, 0);
          return true;
        };
      }
    );
  }
  function volume(canvas, shaders, onState, read) {
    return createRenderer(
      {
        canvas,
        onState,
        options: {
          preserveDrawingBuffer: true,
          antialias: false,
          premultipliedAlpha: true
        },
        vertex: shaders["volume.vert"],
        fragment: shaders["volume.frag"]
      },
      ({ gl, program, texture, buffer }) => {
        const loc = (k) => gl.getUniformLocation(program, k);
        const target = gl.TEXTURE_3D;
        gl.bindTexture(target, texture());
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
          gl.texParameteri(target, k, gl.NEAREST);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
          gl.texParameteri(target, k, gl.CLAMP_TO_EDGE);
        gl.disable(gl.DITHER);
        gl.uniform1i(loc("labels"), 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(target, texture());
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
          gl.texParameteri(target, k, gl.NEAREST);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
          gl.texParameteri(target, k, gl.CLAMP_TO_EDGE);
        gl.texImage3D(
          target,
          0,
          gl.R8UI,
          1,
          1,
          1,
          0,
          gl.RED_INTEGER,
          gl.UNSIGNED_BYTE,
          new Uint8Array(1)
        );
        gl.activeTexture(gl.TEXTURE0);
        let uploadKey, frameKey, size, lastLabels;
        return (v, w, h, lo, hi, units, m, right, down, toward, preview = null) => {
          const {
            band,
            textureRevision,
            paintRevision,
            packDensity,
            selectionGrid,
            opacity: alpha,
            polarity: sign,
            style,
            fade,
            gate,
            negative: invert,
            color
          } = read();
          const bandLocal = preview ? [preview.low, preview.high] : band;
          const shape = hi.map((n, i) => n - lo[i]), key = [
            preview ? "review" + preview.id : textureRevision,
            ...lo,
            ...hi
          ].join();
          if (uploadKey !== key) {
            const limit = Math.min(512, gl.getParameter(gl.MAX_3D_TEXTURE_SIZE));
            const factor = Math.max(
              1,
              Math.cbrt(shape[0] * shape[1] * shape[2] / 16777216)
            );
            size = shape.map(
              (n) => Math.min(limit, Math.max(1, Math.floor(n / factor)))
            );
            if (preview) size = [preview.w, preview.h, preview.d];
            const field = preview ? Float32Array.from(preview.samples) : packDensity(lo, hi, size);
            gl.texImage3D(
              target,
              0,
              gl.R32UI,
              ...size,
              0,
              gl.RED_INTEGER,
              gl.UNSIGNED_INT,
              new Uint32Array(field.buffer)
            );
            if (gl.getError() !== gl.NO_ERROR)
              throw Error("Density texture unavailable");
            uploadKey = key;
          }
          const opacity = preview ? preview.opacity / 100 : alpha, polarity = preview ? -1 : sign;
          const labelKey = [paintRevision, ...lo, ...hi, ...size].join();
          if (style && labelKey !== lastLabels) {
            gl.activeTexture(gl.TEXTURE1);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            try {
              gl.texImage3D(
                target,
                0,
                gl.R8UI,
                ...size,
                0,
                gl.RED_INTEGER,
                gl.UNSIGNED_BYTE,
                selectionGrid(lo, hi, size)
              );
            } finally {
              gl.activeTexture(gl.TEXTURE0);
            }
            if (gl.getError() !== gl.NO_ERROR)
              throw Error("Selection texture unavailable");
            lastLabels = labelKey;
          }
          const negative = preview ? preview.invert : invert;
          const frame = [
            key,
            color,
            negative,
            style,
            paintRevision,
            fade,
            gate,
            w,
            h,
            m,
            ...units,
            ...v.pan,
            ...right,
            ...down,
            ...toward,
            ...bandLocal,
            opacity,
            polarity
          ].join();
          const scale = Math.min(1, Math.sqrt(54e4 / (w * h)));
          const W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(h * scale));
          v.sampleAt = (x, y) => {
            const X = Math.floor(x * W / w), Y = H - 1 - Math.floor(y * H / h);
            if (X < 0 || Y < 0 || X >= W || Y >= H || gl.isContextLost())
              return null;
            const bytes = new Uint8Array(4);
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(X, Y, 1, 1);
            gl.uniform1i(loc("picking"), 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.readPixels(X, Y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
            gl.uniform1i(loc("picking"), 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.disable(gl.SCISSOR_TEST);
            if (!bytes[3]) return null;
            const n = bytes[0] + 256 * bytes[1] + 65536 * bytes[2] + 16777216 * (bytes[3] - 128);
            return [
              n % size[0],
              Math.floor(n / size[0]) % size[1],
              Math.floor(n / (size[0] * size[1]))
            ].map((a, i) => lo[i] + Math.floor((a + 0.5) * shape[i] / size[i]));
          };
          if (frame !== frameKey) {
            if (canvas.width !== W || canvas.height !== H) {
              canvas.width = W;
              canvas.height = H;
            }
            gl.viewport(0, 0, W, H);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform2f(
              loc("center"),
              W * (0.5 + v.pan[0] / w),
              H * (0.5 - v.pan[1] / h)
            );
            for (const [name, dir, mul2] of [
              ["dx", right, w / W / m],
              ["dy", down, h / H / m],
              ["ray", toward, -1]
            ]) {
              gl.uniform3fv(
                loc(name),
                dir.map((d, i) => mul2 * d / (units[i] * shape[i]))
              );
            }
            gl.uniform2f(loc("limits"), ...bandLocal);
            gl.uniform1f(loc("opacity"), opacity * opacity);
            gl.uniform1i(loc("negative"), negative ? 1 : 0);
            gl.uniform1f(loc("polarity"), polarity);
            gl.uniform1i(loc("style"), style);
            gl.uniform1i(loc("gate"), gate ? 1 : 0);
            gl.uniform1f(loc("fade"), fade);
            if (style)
              gl.uniform3fv(
                loc("palette[0]"),
                color.slice(1).match(/../g).map((v2) => parseInt(v2, 16) / 255)
              );
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (gl.getError() !== gl.NO_ERROR)
              throw Error("Volume rendering failed");
            frameKey = frame;
          }
          v.g.drawImage(canvas, 0, 0, w, h);
          return size;
        };
      }
    );
  }
  function createMeasurement(ctx) {
    function measureText(m) {
      if (m.space) {
        const delta2 = m.start.map((x, i2) => m.end[i2] - x), s = ctx.metric();
        if (delta2.some((d, i2) => d && !(Number.isFinite(s[i2]) && s[i2] > 0)))
          return Math.hypot(...delta2).toFixed(2) + " vox";
        return (Math.hypot(...delta2.map((d, i2) => d ? d * s[i2] : 0)) / 10).toFixed(
          2
        ) + " nm";
      }
      const [i, j] = m.v.a, dx = Math.abs(m.end[0] - m.start[0]), dy = Math.abs(m.end[1] - m.start[1]), spacing = ctx.metric();
      function length(w, h) {
        if (w && !(Number.isFinite(spacing[i]) && spacing[i] > 0) || h && !(Number.isFinite(spacing[j]) && spacing[j] > 0))
          return Math.hypot(w, h).toFixed(2) + " vox";
        return (Math.hypot(w ? w * spacing[i] : 0, h ? h * spacing[j] : 0) / 10).toFixed(2) + " nm";
      }
      const diagonal = length(dx, dy);
      return m.box ? ctx.axes[i] + " " + length(dx, 0) + "  " + ctx.axes[j] + " " + length(0, dy) + "  ↗ " + diagonal : diagonal;
    }
    function measureFrame(m) {
      const point = (p) => {
        if (m.space) return p;
        const [i, j, k] = m.v.a, q = [];
        q[i] = p[0];
        q[j] = p[1];
        q[k] = m.depth + 0.5;
        return q;
      };
      const bounds = m.bounds || (ctx.validBounds(m.region) ? m.region : ctx.full);
      const coords = [point(m.start), point(m.end)];
      return {
        bounds,
        analysis: ctx.analysisBounds(bounds),
        parentEndpointsXYZ: coords.map((q) => ctx.toParent(q)),
        localEndpointsXYZ: coords.map((q) => q.map((x, i) => x - bounds[0][i]))
      };
    }
    function measurePoint(e, v, limit) {
      const { x, y, s, l, u } = v.transform, [i, j] = v.a;
      const a = (e.offsetX - x(0)) / s, b = (y(0) - e.offsetY) / s;
      if (!limit && (a < l[i] || a > u[i] || b < l[j] || b > u[j])) return null;
      return [ctx.clamp(a, l[i], u[i]), ctx.clamp(b, l[j], u[j])];
    }
    function samePlane(v) {
      return ctx.ruler && !ctx.ruler.space && ctx.ruler.v === v && ctx.ruler.depth === ctx.P[v.a[2]];
    }
    function measureHit(v, px, py) {
      if (!samePlane(v) || ctx.ruler.waiting) return null;
      const { x, y, l, u } = v.transform, [i, j] = v.a;
      if ([ctx.ruler.start, ctx.ruler.end].some(
        ([a2, b2]) => a2 < l[i] || a2 > u[i] || b2 < l[j] || b2 > u[j]
      ))
        return null;
      const points = [ctx.ruler.start, ctx.ruler.end].map(([a2, b2]) => [
        x(a2),
        y(b2)
      ]);
      const [[a, b], [c, d]] = points;
      if (!ctx.ruler.box) {
        const radius = Math.min(8, Math.hypot(c - a, d - b) * 0.28);
        const end = points.findIndex(
          ([x2, y2]) => Math.hypot(px - x2, py - y2) <= radius
        );
        if (end >= 0) return { end, cursor: "grab" };
        const t = ctx.clamp(
          ((px - a) * (c - a) + (py - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2),
          0,
          1
        );
        if (Math.hypot(px - a - t * (c - a), py - b - t * (d - b)) < 6)
          return { move: true, cursor: "move" };
        return null;
      }
      if (px < Math.min(a, c) - 7 || px > Math.max(a, c) + 7 || py < Math.min(b, d) - 7 || py > Math.max(b, d) + 7)
        return null;
      const edges = [px, py].map((p, k) => {
        const first = points[0][k], last = points[1][k], d0 = Math.abs(p - first), d1 = Math.abs(p - last);
        if (Math.min(d0, d1) <= Math.min(7, Math.abs(last - first) * 0.26) || (p - first) * (p - last) > 0)
          return d0 <= d1 ? 0 : 1;
        return -1;
      });
      const [ex, ey] = edges;
      if (ex < 0 && ey < 0) return { move: true, cursor: "move" };
      return {
        edges,
        cursor: ex < 0 ? "ns-resize" : ey < 0 ? "ew-resize" : (points[ex][0] - points[1 - ex][0]) * (points[ey][1] - points[1 - ey][1]) > 0 ? "nwse-resize" : "nesw-resize"
      };
    }
    function changeMeasure(e, v) {
      const p = measurePoint(e, v, true);
      if (!ctx.drag?.edit) {
        ctx.ruler.end = p;
        return;
      }
      const { edit, before, anchor } = ctx.drag;
      const pts = [before.start.slice(), before.end.slice()], { l, u } = v.transform;
      for (let k = 0; k < 2; k++) {
        const d = v.a[k], a = pts[0][k], b = pts[1][k];
        const delta2 = p[k] - anchor[k];
        if (edit.move) {
          const offset = ctx.clamp(
            delta2,
            l[d] - Math.min(a, b),
            u[d] - Math.max(a, b)
          );
          pts[0][k] += offset;
          pts[1][k] += offset;
        } else {
          const index = edit.end ?? edit.edges[k];
          if (index >= 0)
            pts[index][k] = ctx.clamp(pts[index][k] + delta2, l[d], u[d]);
        }
      }
      [ctx.ruler.start, ctx.ruler.end] = pts;
    }
    function commitMeasure(before) {
      const dx = Math.abs(ctx.ruler.end[0] - ctx.ruler.start[0]), dy = Math.abs(ctx.ruler.end[1] - ctx.ruler.start[1]);
      const valid = (ctx.ruler.sliceFrame && ctx.ruler.box ? Math.min(...ctx.sliceExtents(ctx.ruler).map(Math.abs)) : ctx.ruler.box ? Math.min(dx, dy) : Math.hypot(
        dx,
        dy,
        ctx.ruler.space ? ctx.ruler.end[2] - ctx.ruler.start[2] : 0
      )) > 1e-6;
      if (!valid) {
        if (before) Object.assign(ctx.ruler, before);
        else ctx.ruler = null;
      } else if (before) {
        if (JSON.stringify(before) !== JSON.stringify(ctx.geometry(ctx.ruler)))
          ctx.measureUndo.push({ m: ctx.ruler, before, stamp: ++ctx.sequence });
      } else {
        ctx.measures.push(ctx.ruler);
        ctx.measureUndo.push({ m: ctx.ruler, stamp: ++ctx.sequence });
      }
      ctx.listSignature = "";
      ctx.render();
      if (!before && valid) ctx.revealInstance("measure", ctx.ruler);
    }
    function beginMeasure(e, v) {
      if (e.button !== 0 && e.button !== 1) return;
      e.preventDefault();
      const edit = e.button === 0 ? measureHit(v, e.offsetX, e.offsetY) : null;
      const p = measurePoint(e, v, !!edit);
      if (!p) return;
      if (e.button === 1 && samePlane(v) && ctx.ruler.waiting) {
        ctx.ruler.end = p;
        ctx.ruler.waiting = false;
        commitMeasure();
        return;
      }
      if (!edit)
        ctx.ruler = {
          folder: ctx.folder,
          checked: false,
          v,
          start: p,
          end: p.slice(),
          depth: ctx.P[v.a[2]],
          box: e.button === 0,
          waiting: e.button === 1,
          location: ctx.P.slice(),
          region: ctx.crop ? ctx.copy(ctx.R) : null,
          bounds: ctx.copy(ctx.viewBox()),
          mode: ctx.$("#mode").value,
          thickness: +ctx.$("#depth").value
        };
      if (e.button === 0) {
        ctx.drag = {
          id: e.pointerId,
          ruler: true,
          edit,
          anchor: p,
          before: edit ? ctx.geometry(ctx.ruler) : null
        };
        v.c.setPointerCapture(e.pointerId);
      }
      ctx.render();
    }
    function measure3D(v, e) {
      e.preventDefault();
      const p = ctx.depthPoint(v, e);
      if (!p) {
        v.s.textContent = "No visible sample";
        return;
      }
      ctx.P = p.map(Math.floor);
      if (ctx.ruler?.space && ctx.ruler.waiting) {
        ctx.ruler.end = p;
        ctx.ruler.location = ctx.P.slice();
        ctx.ruler.waiting = false;
        commitMeasure();
      } else {
        ctx.ruler = {
          v,
          folder: ctx.folder,
          checked: false,
          space: true,
          start: p,
          end: p.slice(),
          location: ctx.P.slice(),
          box: false,
          waiting: true,
          region: ctx.crop ? ctx.copy(ctx.R) : null,
          bounds: ctx.copy(ctx.viewBox()),
          thickness: +ctx.$("#depth").value,
          mode: ctx.$("#mode").value
        };
        ctx.render();
      }
    }
    function deleteMeasure() {
      const i = ctx.measures.indexOf(ctx.ruler);
      if (i !== -1) {
        ctx.measureUndo.push({
          deleted: true,
          m: ctx.ruler,
          i,
          stamp: ++ctx.sequence
        });
        ctx.measures.splice(i, 1);
      }
      ctx.ruler = null;
      ctx.listSignature = "";
      ctx.render();
    }
    function undoMeasure() {
      const action = ctx.measureUndo.pop();
      if (!action) return;
      const { m, i, before, deleted } = action;
      if (deleted) {
        ctx.measures.splice(i, 0, m);
        while (action.stamp && ctx.measureUndo.at(-1)?.stamp === action.stamp) {
          const t = ctx.measureUndo.pop();
          ctx.measures.splice(t.i, 0, t.m);
        }
      } else if (before) Object.assign(m, before);
      else {
        ctx.measures.splice(ctx.measures.indexOf(m), 1);
        ctx.ruler = null;
        ctx.listSignature = "";
        ctx.render();
        return;
      }
      ctx.listSignature = "";
      recallMeasure(m);
    }
    function recallMeasure(m) {
      if (!m) return;
      if (ctx.draw || ctx.pending) ctx.exitPicking();
      if (ctx.oblique.on && !m.sliceFrame) ctx.slicerMode(false);
      ctx.showTool("measurePanel");
      if (ctx.folder !== m.folder) {
        ctx.folder = m.folder;
        ctx.anchor = null;
      }
      const region = ctx.items.findIndex(
        (item) => JSON.stringify(item.bounds) === JSON.stringify(m.region)
      );
      if (!ctx.draw && !ctx.pending) {
        if (region >= 0) {
          ctx.roiFolder = ctx.items[region].folder;
          ctx.listItems();
          ctx.current = region;
          ctx.R = ctx.items[region].bounds;
          ctx.historyROI = ctx.items[region].history;
          ctx.crop = true;
        } else ctx.crop = false;
        if (ctx.crop) {
          ctx.enabled = true;
          ctx.picked = true;
          ctx.resetZoom();
        }
      }
      ctx.measuring = true;
      ctx.ruler = m;
      ctx.P = m.location.slice();
      if (m.sliceFrame) {
        if (!ctx.oblique.on) ctx.slicerMode(true);
        if (!ctx.oblique.on) return;
        ctx.measuring = true;
        ctx.ruler = m;
        const f = m.sliceFrame;
        Object.assign(ctx.oblique, {
          pivot: f.center.slice(),
          angles: f.angles.slice(),
          offset: 0,
          cursor: [0, 0],
          pan: [0, 0],
          zoom: null
        });
        ctx.$("#slImg").value = m.thickness;
        ctx.$("#slMode").value = m.mode;
        ctx.showTool("measurePanel");
        ctx.render();
        return;
      }
      ctx.$("#depth").value = m.thickness;
      ctx.$("#mode").value = m.mode;
      ctx.promote(ctx.views.indexOf(m.v));
    }
    return {
      measureText,
      measureFrame,
      measurePoint,
      samePlane,
      measureHit,
      changeMeasure,
      commitMeasure,
      beginMeasure,
      measure3D,
      deleteMeasure,
      undoMeasure,
      recallMeasure
    };
  }
  function createRoi(ctx) {
    function analysisBounds(box = ctx.viewBox()) {
      return {
        start: box[0].slice(),
        endExclusive: box[1].slice(),
        parentStartXYZ: ctx.toParent(box[0]),
        parentEndExclusiveXYZ: ctx.toParent(box[1])
      };
    }
    function validBounds(box) {
      return Array.isArray(box) && box.length === 2 && box.every(
        (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isInteger)
      ) && ctx.D.every(
        (n, i) => box[0][i] >= 0 && box[0][i] < box[1][i] && box[1][i] <= n
      );
    }
    function insideROI(v, x, y) {
      if (!ctx.visible() || ctx.draw || !ctx.overlapsSlab(ctx.R)) return false;
      if (v.a) {
        if (!v.rect) return false;
        const [l, t, w, h] = v.rect;
        return x >= l && x <= l + w && y >= t && y <= t + h;
      }
      return v.basis.every(([a, b]) => {
        const offsets = v.edges.flatMap(({ p, q }) => [p, q]).map(([u, w]) => a * (w - y) - b * (u - x));
        return Math.min(...offsets) <= 0 && Math.max(...offsets) >= 0;
      });
    }
    function centerROI() {
      ctx.P = ctx.D.map((_, i) => Math.floor((ctx.R[0][i] + ctx.R[1][i]) / 2));
    }
    function beginROI() {
      if (ctx.crop) ctx.draftBounds = ctx.copy(ctx.viewBox());
      else if (!ctx.draw && !ctx.pending) ctx.draftBounds = null;
      ctx.showTool("roiPanel");
      ctx.listSelectionActive = false;
      ctx.lastPanel = "roi";
      ctx.measuring = false;
      ctx.ruler = null;
      if (ctx.crop) ctx.resetZoom();
      ctx.pending = false;
      ctx.picked = false;
      ctx.enabled = true;
      ctx.draw = true;
      ctx.crop = false;
      ctx.R = ctx.copy(ctx.viewBox());
      ctx.historyROI = [];
      if (ctx.$("section.max article.big") === ctx.views[2].c.parentElement)
        ctx.toggle(null);
      ctx.render();
    }
    function cancelROI() {
      ctx.draftBounds = null;
      ctx.pending = false;
      ctx.draw = false;
      ctx.R = ctx.items[ctx.current]?.bounds ?? ctx.copy(ctx.full);
      ctx.historyROI = ctx.items[ctx.current]?.history ?? [];
    }
    function removeROI() {
      if (ctx.pending) {
        beginROI();
        return;
      }
      if (!ctx.picked || !ctx.visible() || ctx.draw || ctx.current < 0) return;
      const [item] = ctx.items.splice(ctx.current, 1);
      ctx.removed.push({ item, index: ctx.current, stamp: ++ctx.sequence });
      ctx.current = ctx.items.findIndex((m) => m.folder === ctx.roiFolder);
      ctx.picked = false;
      ctx.crop = false;
      ctx.enabled = ctx.current >= 0;
      cancelROI();
      ctx.listItems();
      ctx.render();
    }
    function storeDraft() {
      if (!ctx.pending) return;
      ctx.items.push({
        folder: ctx.roiFolder,
        checked: false,
        bounds: ctx.R,
        history: ctx.historyROI,
        created: ++ctx.sequence
      });
      ctx.current = ctx.items.length - 1;
      ctx.listItems();
      ctx.revealInstance("roi", ctx.items[ctx.current]);
    }
    function saveNext() {
      if (!ctx.pending) return;
      storeDraft();
      beginROI();
    }
    function roiName(i) {
      return "ROI " + String(i + 1).padStart(3, "0");
    }
    function remember() {
      ctx.historyROI.push({
        box: ctx.copy(ctx.R),
        stamp: ++ctx.sequence,
        point: ctx.drag?.target?.translate ? ctx.P.slice() : null
      });
    }
    function moveBox(v, target, dx, dy) {
      const [lo, hi] = ctx.drag.b;
      function shift(d, n) {
        const [a, b] = ctx.viewBox(), delta2 = ctx.clamp(Math.round(n), a[d] - lo[d], b[d] - hi[d]);
        ctx.R[0][d] = lo[d] + delta2;
        ctx.R[1][d] = hi[d] + delta2;
        ctx.P[d] = ctx.clamp(
          ctx.drag.point[d] + delta2,
          ctx.R[0][d],
          ctx.R[1][d] - 1
        );
      }
      if (v.a) {
        shift(v.a[0], dx / target.scale);
        shift(v.a[1], -dy / target.scale);
      } else if (ctx.drag.vertical) {
        if (Math.abs(target.basis[2][1]) > 1e-8)
          shift(2, dy / target.basis[2][1]);
      } else {
        const [[a, b], [c, d]] = target.basis, det = a * d - b * c;
        if (Math.abs(det) < 1e-8) return;
        shift(0, (d * dx - c * dy) / det);
        shift(1, (a * dy - b * dx) / det);
      }
    }
    function hit(v, x, y) {
      if (ctx.crop || !ctx.visible() || ctx.draw || v.a && !v.rect) return;
      if (v.a) {
        if (ctx.crop) return;
        const [l, t, w, h] = v.rect;
        if (x < l - 7 || x > l + w + 7 || y < t - 7 || y > t + h + 7) return;
        const faces = [];
        if (Math.min(Math.abs(x - l), Math.abs(x - l - w)) <= Math.min(7, w * 0.26) || x < l || x > l + w)
          faces.push([v.a[0], +(x > l + w / 2)]);
        if (Math.min(Math.abs(y - t), Math.abs(y - t - h)) <= Math.min(7, h * 0.26) || y < t || y > t + h)
          faces.push([v.a[1], +(y < t + h / 2)]);
        if (faces.length)
          return {
            faces,
            scale: v.scale,
            cursor: faces.length === 2 ? faces[0][1] === faces[1][1] ? "nesw-resize" : "nwse-resize" : faces[0][0] === v.a[0] ? "ew-resize" : "ns-resize"
          };
        if (insideROI(v, x, y))
          return { translate: true, scale: v.scale, cursor: "move" };
      } else {
        if (!v.handles?.length) return;
        const cx = (v.handles[0].x + v.handles[1].x) / 2, cy = (v.handles[0].y + v.handles[1].y) / 2;
        if (Math.hypot(x - cx, y - cy) < 5)
          return { translate: true, basis: v.basis, cursor: "move" };
        const dot2 = v.handles.find((h) => Math.hypot(x - h.x, y - h.y) < 9);
        if (dot2) return { dot: dot2, cursor: "grab" };
        let best = 7, result;
        for (const { p, q, faces } of v.edges) {
          const a = q[0] - p[0], b = q[1] - p[1], u = ctx.clamp(
            ((x - p[0]) * a + (y - p[1]) * b) / (a * a + b * b),
            0,
            1
          );
          const dist = Math.hypot(x - p[0] - a * u, y - p[1] - b * u);
          if (dist < best) {
            best = dist;
            result = { faces, basis: v.basis, cursor: "move" };
          }
        }
        return result || (insideROI(v, x, y) && !ctx.planeHit(v, x, y) ? { translate: true, basis: v.basis, cursor: "move" } : null);
      }
    }
    function resize(v, target, x, y) {
      const { faces, basis, scale, dot: dot2 } = target;
      const set = ([d2, t], delta2) => { ctx.face(t, d2, Math.round(ctx.drag.b[t][d2] + delta2)); ctx.P[d2] = ctx.clamp(ctx.P[d2], ctx.R[0][d2], ctx.R[1][d2] - 1); };
      if (dot2) {
        const { a: a2, b: b2, d: d2, t } = dot2;
        if (a2 * a2 + b2 * b2 < 1e-10) return;
        set([d2, t], (x * a2 + y * b2) / (a2 * a2 + b2 * b2));
        return;
      }
      if (v.a) {
        for (const f of faces) set(f, (f[0] === v.a[0] ? x : -y) / scale);
        return;
      }
      const [[a, b], [c, d]] = faces.map(([i]) => basis[i]);
      const det = a * d - b * c;
      if (Math.abs(det) < 0.12 * Math.hypot(a, b) * Math.hypot(c, d)) {
        const f = Math.hypot(a, b) > Math.hypot(c, d) ? faces[0] : faces[1];
        const [u, w] = basis[f[0]];
        set(f, (x * u + y * w) / (u * u + w * w));
        return;
      }
      set(faces[0], (x * d - y * c) / det);
      set(faces[1], (a * y - b * x) / det);
    }
    return {
      analysisBounds,
      validBounds,
      insideROI,
      centerROI,
      beginROI,
      cancelROI,
      removeROI,
      storeDraft,
      saveNext,
      roiName,
      remember,
      moveBox,
      hit,
      resize
    };
  }
  function createSegmentation(ctx) {
    function ballSections(b) {
      const guides = b.rings, sections = [], extra = ctx.marginPercent() / 100;
      let j = 0;
      for (let z = guides[0].z; z <= guides.at(-1).z; z++) {
        while (j + 1 < guides.length - 1 && z > guides[j + 1].z) j++;
        const s = guides[j], t = guides[j + 1] || s, u = (z - s.z) / (t.z - s.z || 1);
        let rad2 = s.r + (t.r - s.r) * u;
        if (guides.length === 3 && !guides.some((g) => g.points)) {
          const [p, q, r] = guides, f = (a, c, d) => a.r * a.r * (z - c.z) * (z - d.z) / ((a.z - c.z) * (a.z - d.z));
          const fit = Math.sqrt(f(p, q, r) + f(q, p, r) + f(r, p, q));
          if (fit >= 0.8 * rad2 && fit <= 1.5 * Math.max(p.r, q.r, r.r)) rad2 = fit;
        }
        sections.push({
          x: s.x + u * (t.x - s.x),
          y: s.y + u * (t.y - s.y),
          r: rad2 * (1 + extra) + 0.5,
          z,
          s,
          t,
          u
        });
      }
      return sections;
    }
    function contourField(r, x0, y0, w, h) {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      ctx.ringPath(
        g,
        r,
        (x) => x - x0,
        (y) => y - y0,
        1
      );
      g.fill("evenodd");
      const data = g.getImageData(0, 0, w, h).data, mask = new Uint8Array(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = +(data[i * 4 + 3] >= 128);
      return signedField(mask, w, h, 1, 1);
    }
    function ballLimits(b) {
      const [i, j, k] = b.a, [l, h] = b.box, stride = ctx.volume.stride, inside = [], outside = [];
      for (const r of b.rings) {
        const path = r.points ? document.createElement("canvas").getContext("2d") : null;
        if (path)
          ctx.ringPath(
            path,
            r,
            (x) => x,
            (y) => y,
            1
          );
        const step = Math.max(1, Math.floor(r.r / 45)), edge = 1.55 * r.r + 2;
        for (let y = Math.max(l[j], Math.floor(r.y - edge)); y < Math.min(h[j], r.y + edge); y += step)
          for (let x = Math.max(l[i], Math.floor(r.x - edge)); x < Math.min(h[i], r.x + edge); x += step) {
            const d = Math.hypot(x + 0.5 - r.x, y + 0.5 - r.y);
            const target = (path ? path.isPointInPath(x + 0.5, y + 0.5, "evenodd") : d < 0.72 * r.r) ? inside : d > 1.15 * r.r + 1 && d <= edge ? outside : null;
            if (!target) continue;
            const val = ctx.voxel(
              ctx.volume,
              x * stride[i] + y * stride[j] + r.z * stride[k]
            );
            if (Number.isFinite(val)) target.push(val);
          }
      }
      const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
      const core = median(inside), bg = median(outside), mode = ctx.$("#ballMode").value;
      if (mode === "band") return ctx.band.slice();
      let cut = ctx.$("#ballCut").valueAsNumber;
      if (mode === "auto" || !Number.isFinite(cut)) {
        if (!Number.isFinite(core) || !Number.isFinite(bg) || core === bg)
          throw Error(
            "No reliable inside/outside contrast. Set a raw threshold or use Density band."
          );
        cut = (core + bg) / 2;
        ctx.$("#ballCut").value = +cut.toPrecision(8);
      }
      return (mode === "auto" ? core < bg : mode === "low") ? [-Infinity, cut] : [cut, Infinity];
    }
    async function runBall() {
      const b = ctx.ball;
      clearTimeout(b?.timer);
      if (!b || !b.rings.length || ctx.drag) return;
      const ticket = ++b.ticket;
      const live = () => ctx.ball === b && ticket === b.ticket && ctx.activeLayer === b.m && String(ctx.viewBox()) === String(b.box);
      ctx.segBusy = true;
      ctx.segPreview = null;
      ctx.paintRevision++;
      ctx.$("#ballInfo").textContent = "";
      ctx.render();
      try {
        let push = function(t) {
          let left = t, right = t, base = t - t % w;
          while (left > base && has(left - 1)) left--;
          while (right + 1 < base + w && has(right + 1)) right++;
          const z = Math.floor(t / n), dst = out[z].bits;
          for (let q = left; q <= right; q++) {
            bits[q >> 3] &= ~(1 << (q & 7));
            if (!exterior) {
              const p = q - z * n;
              dst[p >> 3] |= 1 << (p & 7);
            }
          }
          if (!exterior) count += right - left + 1;
          if (top === stack.length) {
            const next = new Int32Array(top * 2);
            next.set(stack);
            stack = next;
          }
          stack[top++] = left;
          stack[top++] = right;
          return right;
        }, scan = function(a, c) {
          for (let t = a; t <= c; t++) if (has(t)) t = push(t);
        };
        const [i, j, k] = b.a, [l, h] = b.box, mid = b.rings[Math.floor(b.rings.length / 2)];
        const sections = ballSections(b), [low, high] = ballLimits(b);
        const limits = low === -Infinity ? "≤ " + ctx.pretty(high) : high === Infinity ? "≥ " + ctx.pretty(low) : ctx.pretty(low) + " … " + ctx.pretty(high);
        ctx.$("#ballInfo").textContent = "Raw density " + limits;
        const start = (axis, d2) => Math.max(
          l[d2],
          Math.floor(Math.min(...sections.map((s) => s[axis] - s.r)))
        );
        const end = (axis, d2) => Math.min(
          h[d2],
          Math.ceil(Math.max(...sections.map((s) => s[axis] + s.r)))
        );
        const x0 = start("x", i), x1 = end("x", i), y0 = start("y", j), y1 = end("y", j);
        const w = x1 - x0, height = y1 - y0, n = w * height, d = sections.length;
        if (n * d > 2147483647) throw Error("Use a smaller ROI for this volume.");
        const bits = new Uint8Array(Math.ceil(n * d / 8)), stride = ctx.volume.stride, src = ctx.volume;
        const smooth = ctx.$("#ballSmooth").checked;
        const fields = /* @__PURE__ */ new Map(), pad = ctx.marginPercent() / 100;
        let best = Infinity, seed = -1, time = performance.now();
        const pause = async (text) => {
          ctx.segMsg(text);
          await new Promise((r) => setTimeout(r, 0));
          time = performance.now();
        };
        for (let z = 0; z < d; z++) {
          const s = sections[z];
          if (s.s.points || s.t.points) {
            for (const key of fields.keys())
              if (key !== s.s && key !== s.t) fields.delete(key);
            for (const r of [s.s, s.t])
              if (!fields.has(r))
                fields.set(r, contourField(r, x0, y0, w, height));
          }
          const A = fields.get(s.s), B = fields.get(s.t);
          for (let y = Math.max(y0, Math.floor(s.y - s.r)); y < Math.min(y1, s.y + s.r); y++) {
            const span = Math.sqrt(s.r * s.r - (y + 0.5 - s.y) ** 2);
            const right = Math.min(x1, Math.floor(s.x + span - 0.5) + 1);
            let offset = y * stride[j] + s.z * stride[k];
            for (let x = Math.max(x0, Math.ceil(s.x - span - 0.5)); x < right; x++) {
              if (A && B && (s.s.points || s.t.points)) {
                const u = (y - y0) * w + x - x0;
                if ((1 - s.u) * A[u] + s.u * B[u] + s.r * pad / (1 + pad) <= 0)
                  continue;
              }
              const index = offset + x * stride[i];
              let value = ctx.voxel(src, index);
              if (!Number.isFinite(value)) continue;
              if (smooth && x > l[i] && x + 1 < h[i] && y > l[j] && y + 1 < h[j] && z > 0 && z + 1 < d) {
                value = (2 * value + ctx.voxel(src, index - stride[i]) + ctx.voxel(src, index + stride[i]) + ctx.voxel(src, index - stride[j]) + ctx.voxel(src, index + stride[j]) + ctx.voxel(src, index - stride[k]) + ctx.voxel(src, index + stride[k])) / 8;
              }
              if (!(value >= low && value <= high)) continue;
              const idx = z * n + (y - y0) * w + x - x0;
              bits[idx >> 3] |= 1 << (idx & 7);
              if (s.z === mid.z) {
                const dist = (x + 0.5 - mid.x) ** 2 + (y + 0.5 - mid.y) ** 2;
                if (dist < best) {
                  best = dist;
                  seed = idx;
                }
              }
            }
            if ((y & 31) === 0 && performance.now() - time > 14) {
              await pause("Density · " + Math.round(100 * z / d) + "%");
              if (!live()) return;
            }
          }
        }
        if (seed < 0 || !mid.points && best > Math.max(1, mid.r * 0.65) ** 2)
          throw Error(
            "No matching density near the middle center. Adjust threshold or redraw."
          );
        const out = sections.map((s) => {
          const [lo, hi] = ctx.copy(b.box);
          lo[i] = x0;
          hi[i] = x1;
          lo[j] = y0;
          hi[j] = y1;
          lo[k] = s.z;
          hi[k] = s.z + 1;
          return {
            kind: "Density",
            lo,
            hi,
            a: b.a,
            center: s.z,
            depth: 1,
            w,
            clip: b.box,
            bits: new Uint8Array(Math.ceil(n / 8))
          };
        });
        let count = 0, top = 0, stack = new Int32Array(8192), exterior = false;
        const has = (t) => bits[t >> 3] & 1 << (t & 7);
        async function flood() {
          let runs = 0;
          while (top) {
            const right = stack[--top], left = stack[--top], pos = left % n;
            if (pos >= w) scan(left - w, right - w);
            if (pos < n - w) scan(left + w, right + w);
            if (left >= n) scan(left - n, right - n);
            if (left < n * (d - 1)) scan(left + n, right + n);
            if ((++runs & 2047) === 0 && performance.now() - time > 14) {
              await pause(
                exterior ? "Checking enclosed gaps…" : "Connected · " + count.toLocaleString("en-GB") + " vox"
              );
              if (!live()) return;
            }
          }
        }
        push(seed);
        await flood();
        if (!live()) return;
        const fill = ctx.$("#ballFill").checked, rawCount = count;
        if (fill) {
          exterior = true;
          bits.fill(255);
          for (let z = 0; z < d; z++) {
            const dst = out[z].bits;
            for (let p = 0, t = z * n; p < n; p++, t++)
              if (dst[p >> 3] & 1 << (p & 7)) bits[t >> 3] &= ~(1 << (t & 7));
            if (performance.now() - time > 14) {
              await pause("Checking enclosed gaps…");
              if (!live()) return;
            }
          }
          for (let z = 0; z < d; z++) {
            const base = z * n;
            if (z === 0 || z === d - 1) scan(base, base + n - 1);
            else {
              scan(base, base + w - 1);
              scan(base + n - w, base + n - 1);
              for (let y = 1; y < height - 1; y++) {
                const t = base + y * w;
                if (has(t)) push(t);
                if (has(t + w - 1)) push(t + w - 1);
              }
            }
            await flood();
            if (!live()) return;
          }
          for (let z = 0; z < d; z++) {
            const dst = out[z].bits;
            for (let p = 0, t = z * n; p < n; p++, t++)
              if (has(t)) {
                dst[p >> 3] |= 1 << (p & 7);
                count++;
              }
            if (performance.now() - time > 14) {
              await pause("Filling enclosed gaps…");
              if (!live()) return;
            }
          }
          ctx.$("#ballInfo").textContent += " · filled " + (count - rawCount).toLocaleString("en-GB") + " vox";
        }
        if (!live()) return;
        const planes2 = out.filter((s) => s.bits.some(Boolean));
        const note = "Contours · " + ctx.axes[k] + " " + b.rings.map((r) => r.z).join("/") + " · density " + limits + " · margin " + ctx.marginPercent() + "%" + (smooth ? " · smoothed" : "");
        for (const p of planes2)
          p.note = note + (fill ? " · fill enclosed gaps" : "");
        ctx.segPreview = { m: b.m, out: planes2 };
        ctx.paintRevision++;
        if (!b.active && b.rings.length === 3) {
          ctx.P[k] = mid.z;
          ctx.P[i] = ctx.clamp(Math.floor(mid.x), l[i], h[i] - 1);
          ctx.P[j] = ctx.clamp(Math.floor(mid.y), l[j], h[j] - 1);
        }
        ctx.segMsg(
          (planes2.length < d ? "Partial · check end slices. " : "Preview · ") + planes2.length + "/" + d + " slices · " + count.toLocaleString("en-GB") + " vox"
        );
      } catch (err) {
        if (live()) ctx.segMsg(err.message);
      } finally {
        if (ctx.ball === b && ticket === b.ticket) {
          ctx.segBusy = false;
          ctx.render();
          ctx.$("#segMsg").scrollIntoView({ block: "nearest" });
        }
      }
    }
    function signedField(mask, w, h, sx, sy) {
      const W = w + 2, H = h + 2, N = W * H, L = Math.max(W, H);
      const v = new Int32Array(L), q = new Float64Array(L + 1), line = new Float64Array(L);
      function pass(data, start, n, stride, d) {
        let top = -1;
        for (let i = 0; i < n; i++) {
          const f = line[i] = data[start + i * stride];
          if (!Number.isFinite(f)) continue;
          let x = -Infinity;
          while (top >= 0) {
            const j = v[top];
            x = (i + j) / 2 + (f - line[j]) / (2 * d * (i - j));
            if (x > q[top]) break;
            top--;
          }
          v[++top] = i;
          q[top] = top ? x : -Infinity;
        }
        if (top < 0) return;
        for (let i = 0, j = 0; i < n; i++) {
          while (j < top && q[j + 1] < i) j++;
          data[start + i * stride] = line[v[j]] + d * (i - v[j]) ** 2;
        }
      }
      const dist = new Float64Array(N), out = new Float32Array(w * h);
      for (const inside of [false, true]) {
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const on = x > 0 && x <= w && y > 0 && y <= h && !!mask[(y - 1) * w + x - 1];
            dist[y * W + x] = on === inside ? 0 : Infinity;
          }
        for (let y = 0; y < H; y++) pass(dist, y * W, W, 1, sx * sx);
        for (let x = 0; x < W; x++) pass(dist, x, H, W, sy * sy);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++)
            out[y * w + x] += (inside ? -1 : 1) * Math.sqrt(dist[(y + 1) * W + x + 1]);
      }
      return out;
    }
    function segPlaneAt(a, z, box) {
      const [l, u] = ctx.copy(box), k = a[2];
      l[k] = z;
      u[k] = z + 1;
      return selectionGrid(
        l,
        u,
        u.map((n, i) => n - l[i]),
        ctx.activeLayer
      );
    }
    function planeStroke(mask, a, z, box, note) {
      const [lo, hi] = ctx.copy(box), [i, j, k] = a, w = hi[i] - lo[i], bits = new Uint8Array(Math.ceil(mask.length / 8));
      let n = 0;
      for (let q = 0; q < mask.length; q++)
        if (mask[q]) {
          bits[q >> 3] |= 1 << (q & 7);
          n++;
        }
      if (!n) return null;
      lo[k] = z;
      hi[k] = z + 1;
      return {
        kind: "Plane",
        note,
        a,
        lo,
        hi,
        w,
        bits,
        clip: ctx.copy(box),
        depth: 1,
        center: z
      };
    }
    function copyAdjacent(dir) {
      if (!ctx.segActive || ctx.segAnchor || ctx.polygonDraft || ctx.drag) return;
      const a = ctx.imageView.a, k = a[2], z = ctx.P[k] + dir, box = ctx.viewBox();
      if (z < box[0][k] || z >= box[1][k])
        return ctx.segMsg("Outside this region.");
      if (segPlaneAt(a, z, box).some(Boolean))
        return ctx.segMsg("Destination already marked. No change.");
      const s = planeStroke(
        segPlaneAt(a, ctx.P[k], box),
        a,
        z,
        box,
        "Copy " + ctx.axes[k] + " " + ctx.P[k] + " → " + z
      );
      if (!s) return ctx.segMsg("Current slice is empty.");
      const m = ctx.activeLayer;
      m.strokes.push(s);
      ctx.P[k] = z;
      ctx.paintChange(() => m.strokes.pop());
      ctx.segMsg("Copied to " + ctx.axes[k] + " " + z + ". Check the boundary.");
    }
    function segIdentity() {
      return {
        source: ctx.source(),
        shape: ctx.D.slice(),
        spacing: ctx.metric().slice(),
        start: ctx.toParent([0, 0, 0]),
        origin: [49, 50, 51].map(
          (i) => ctx.volume.header.getFloat32(i * 4, ctx.volume.le)
        )
      };
    }
    function unpackLabels(doc) {
      const expected = segIdentity();
      if (doc?.format !== "TomoSpace-labels-1" || !doc.image || Object.keys(expected).some(
        (k) => JSON.stringify(doc.image[k]) !== JSON.stringify(expected[k])
      ))
        throw Error("Check source, shape, spacing and origin.");
      if (!Array.isArray(doc.labels) || !doc.labels.length || doc.labels.length > 512)
        throw Error("Invalid label count.");
      return doc.labels.map((m, index) => {
        if (typeof m.name !== "string" || typeof m.group !== "string" || !/^#[0-9a-f]{6}$/i.test(m.color) || !Array.isArray(m.strokes))
          throw Error("Invalid label.");
        const strokes = m.strokes.map((s) => {
          const { a, lo, hi, w, clip } = s;
          if (!Array.isArray(a) || !ctx.views.some(
            (v) => v.a && JSON.stringify(v.a) === JSON.stringify(a)
          ) || !ctx.validBounds([lo, hi]) || !ctx.validBounds(clip) || w !== hi[a[0]] - lo[a[0]] || lo.some((x, i) => x < clip[0][i] || hi[i] > clip[1][i]) || s.sphere && (!Array.isArray(s.sphere) || s.sphere.length !== 2 || !s.sphere.every(Number.isFinite) || !Number.isFinite(s.radius) || s.radius <= 0 || !Number.isFinite(s.depth) || s.depth <= 0 || !Number.isFinite(s.center)))
            throw Error("Invalid stroke geometry.");
          const bytes = Math.ceil(w * (hi[a[1]] - lo[a[1]]) / 8);
          if (typeof s.bits !== "string" || s.bits.length !== 4 * Math.ceil(bytes / 3))
            throw Error("Invalid raster size.");
          const bits = Uint8Array.from(atob(s.bits), (c) => c.charCodeAt(0));
          if (bits.length !== bytes) throw Error("Invalid raster data.");
          return {
            a,
            lo,
            hi,
            w,
            clip,
            bits,
            kind: "Imported",
            sphere: s.sphere,
            center: s.center,
            radius: s.radius,
            depth: s.depth,
            erase: !!s.erase,
            intersect: !!s.intersect
          };
        });
        return {
          uid: typeof m.uid === "string" ? m.uid : crypto.randomUUID(),
          origin: m.origin,
          name: m.name.slice(0, 48),
          group: m.group.slice(0, 48),
          serial: index + 1,
          color: m.color,
          strokes
        };
      });
    }
    function selectionGrid(lo, hi, size, layer = ctx.displaySelection()) {
      const [w, h, d] = size, N = w * h * d, stride = [1, w, w * h], out = new Uint8Array(N);
      const coord = size.map(
        (n, i) => Int32Array.from(
          { length: n },
          (_, j) => lo[i] + Math.floor((j + 0.5) * (hi[i] - lo[i]) / n)
        )
      );
      const edge = (axis, x) => ctx.clamp(
        Math.ceil((x - lo[axis]) * size[axis] / (hi[axis] - lo[axis]) - 0.5),
        0,
        size[axis]
      );
      const tmp = out;
      if (layer?.strokes.length || ctx.segPreview && ctx.segPreview.m === layer) {
        const strokes = ctx.segPreview?.m === layer ? [...layer.strokes, ...ctx.segPreview.out] : layer.strokes;
        for (const s of strokes) {
          const [i, j, k] = s.a, a = s.lo.map((x, t) => edge(t, x)), b = s.hi.map((x, t) => edge(t, x));
          if (s.intersect && !s.erase) {
            const start = s.clip[0].map((x, t) => edge(t, x)), end = s.clip[1].map((x, t) => edge(t, x));
            for (let y = start[j]; y < end[j]; y++)
              for (let x = start[i]; x < end[i]; x++) {
                const n = (coord[j][y] - s.lo[j]) * s.w + coord[i][x] - s.lo[i];
                if (x >= a[i] && x < b[i] && y >= a[j] && y < b[j] && s.bits[n >> 3] & 1 << (n & 7))
                  continue;
                const offset = x * stride[i] + y * stride[j];
                for (let z = start[k]; z < end[k]; z++)
                  tmp[offset + z * stride[k]] = 0;
              }
            continue;
          }
          if (a.some((x, t) => x >= b[t])) continue;
          for (let y = a[j]; y < b[j]; y++)
            for (let x = a[i]; x < b[i]; x++) {
              const X = coord[i][x], Y = coord[j][y], n = (Y - s.lo[j]) * s.w + X - s.lo[i];
              if (!(s.bits[n >> 3] & 1 << (n & 7))) continue;
              const offset = x * stride[i] + y * stride[j];
              const r2 = s.sphere ? ((X + 0.5 - s.sphere[0]) ** 2 + (Y + 0.5 - s.sphere[1]) ** 2) / s.radius ** 2 : 0;
              for (let z = a[k]; z < b[k]; z++) {
                if (s.sphere && r2 + ((coord[k][z] - s.center) / (s.depth / 2)) ** 2 > 1)
                  continue;
                tmp[offset + z * stride[k]] = s.erase ? 0 : 1;
              }
            }
        }
      }
      return out;
    }
    function selectionSlice(v) {
      const [i, j, k] = v.a, [l, u] = ctx.viewBox(), lo = l.slice(), hi = u.slice();
      lo[k] = ctx.P[k];
      hi[k] = ctx.P[k] + 1;
      const key = [
        ctx.paintRevision,
        ctx.segActive,
        ctx.$("#segOutline").checked,
        ctx.$("#segOpacity").value,
        ctx.$("#dimOutside").value,
        ...lo,
        ...hi
      ].join();
      if (v.paintCache?.key === key) return v.paintCache;
      const size = hi.map((n, t) => n - lo[t]), labels = selectionGrid(lo, hi, size);
      const canvas = document.createElement("canvas"), w = canvas.width = size[i], h = canvas.height = size[j];
      const g = canvas.getContext("2d"), im = g.createImageData(w, h), colors = [parseInt(ctx.displaySelection().color.slice(1), 16)];
      const darkness = Math.round(255 * (1 - ctx.$("#dimOutside").value / 100));
      const outline = ctx.segActive && ctx.$("#segOutline").checked, opacity = ctx.segActive ? Math.round(255 * ctx.$("#segOpacity").value / 100) : 60;
      for (let n = 0; n < labels.length; n++) {
        const p = 4 * ((h - 1 - Math.floor(n / w)) * w + n % w);
        if (!labels[n]) {
          im.data[p + 3] = darkness;
          continue;
        }
        if (outline && n % w && n % w !== w - 1 && labels[n - 1] && labels[n + 1] && labels[n - w] && labels[n + w])
          continue;
        const c = colors[labels[n] - 1];
        im.data[p] = c >> 16;
        im.data[p + 1] = c >> 8 & 255;
        im.data[p + 2] = c & 255;
        im.data[p + 3] = opacity;
      }
      g.putImageData(im, 0, 0);
      return v.paintCache = { key, canvas, labels };
    }
    function strokePath(g, s) {
      g.beginPath();
      if (s.kind === "Sphere" || s.points.length === 1) {
        g.arc(...s.points[0], s.radius, 0, 2 * Math.PI);
        g.fill();
      } else {
        for (const p of s.points) g.lineTo(...p);
        if (s.kind === "Lasso" || s.kind === "Polygon") {
          g.closePath();
          g.fill("evenodd");
        } else {
          g.lineCap = g.lineJoin = "round";
          g.lineWidth = 2 * s.radius;
          g.stroke();
        }
      }
    }
    return {
      ballSections,
      contourField,
      ballLimits,
      runBall,
      signedField,
      segPlaneAt,
      planeStroke,
      copyAdjacent,
      segIdentity,
      unpackLabels,
      selectionGrid,
      selectionSlice,
      strokePath
    };
  }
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
    const words = [];
    for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
      if (line.startsWith(";"))
        throw Error("Multiline STAR values are unsupported");
      const re = /\s*(?:'([^']*)'(?=\s|$)|"([^"]*)"(?=\s|$)|(\S+))/gy;
      let m;
      while (m = re.exec(line)) {
        if (m[3]?.startsWith("#")) break;
        if (/^['"]/.test(m[3])) throw Error("Bad STAR quotes");
        words.push({ v: m[1] ?? m[2] ?? m[3], key: m[3] || "" });
      }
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
      while (!control(i)) {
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
        rows.push({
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
    return { meta, rows, refs };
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
      step: pixel * bin,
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
  const annotationId = () => crypto.randomUUID();
  function identify(o) {
    o.uid ??= annotationId();
    o.records ??= [];
    while (o.records.length < o.items.length)
      o.records.push({ uid: annotationId() });
    return o;
  }
  const midpoint = (a, b) => a.map((x, k) => (x + b[k]) / 2);
  const delta = (a, b) => a.map((x, k) => x - b[k]);
  function direction(tail, head, spacing = [1, 1, 1]) {
    const d = delta(head, tail).map((x, k) => x * spacing[k]), length = Math.hypot(...d);
    if (!Number.isFinite(length) || length < 1e-8)
      throw Error("Choose distinct endpoints.");
    return { length, unit: d.map((x) => x / length) };
  }
  function validateRecords(o, ids) {
    if (o.records !== void 0 && (!Array.isArray(o.records) || o.records.length !== o.items.length))
      throw Error("Invalid annotation count");
    identify(o);
    for (const r of [o, ...o.records]) {
      if (typeof r?.uid !== "string" || !/^[-a-zA-Z0-9_]{1,90}$/.test(r.uid) || ids.has(r.uid))
        throw Error("Invalid or duplicate ID");
      ids.add(r.uid);
    }
    o.records.forEach((r, i) => {
      if (r.qc && !["Accepted", "Uncertain", "Rejected"].includes(r.qc))
        throw Error("Invalid review");
      if (r.side) {
        if (!r.tail || !Array.isArray(r.side) || r.side.length !== 3 || !r.side.every(Number.isFinite))
          throw Error("Invalid side point");
        relFrame(r, [1, 1, 1]);
      }
      if (!r.tail && !r.head) return;
      if (o.type || ![r.tail, r.head].every(
        (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)
      ))
        throw Error("Invalid endpoints");
      direction(r.tail, r.head);
      if (midpoint(r.tail, r.head).some(
        (x, k) => Math.abs(x - o.items[i][0][k]) > 1e-6
      ))
        throw Error("Center mismatch");
    });
  }
  function moveParticle(record, center, part, p, dims) {
    if (!record.tail) {
      center.splice(0, 3, ...p);
      return;
    }
    const shift = delta(p, center);
    const moved = (k) => part === "center" ? record[k].map((x, i) => x + shift[i]) : part === k ? p : record[k];
    const tail = moved("tail"), head = moved("head");
    if ([tail, head].some((q) => q.some((x, k) => x < 0 || x > dims[k] - 1)))
      throw Error("Endpoint outside volume.");
    direction(tail, head);
    if (record.side) {
      const side = moved("side");
      relFrame({ tail, head, side }, [1, 1, 1]);
      record.side = side;
    }
    Object.assign(record, { tail, head });
    center.splice(0, 3, ...midpoint(tail, head));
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
  function particleTables(o, spacing, accepted = false, random = false) {
    const rows = [], axes = [], motl = [
      "CCC,reserved,reserved,pIndex,wedgeWT,adjCCC,NA,NA,NA,NA,xOffset,yOffset,zOffset,NA,NA,oldClass,EulerZ(1),EulerZ(3),EulerX(2),class,CREATED WITH TomoSpace"
    ];
    const coords = [
      "id,mode,qc,centerX,centerY,centerZ,tailX,tailY,tailZ,headX,headY,headZ,unitX,unitY,unitZ,lengthAngstrom,peetRow"
    ];
    validateRecords(o, /* @__PURE__ */ new Set());
    o.records.forEach((r, i) => {
      if (accepted && r.qc !== "Accepted") return;
      const center = o.items[i][0], row = { ...r, center };
      rows.push(row);
      let physical;
      if (r.tail) {
        const axis = delta(r.head, r.tail);
        if (spacing.every((x) => x > 0 && Number.isFinite(x)))
          physical = direction(r.tail, r.head, spacing);
        axes.push(axis.join(","));
        row.index = axes.length;
        row.roll = random ? Math.random() * Math.PI * 2 : 0;
        motl.push(
          [
            1,
            0,
            0,
            row.index,
            1,
            ...Array(11).fill(0),
            ...motiveAngles(axis, row.roll),
            0
          ].join(",")
        );
      }
      const blank = ["", "", ""];
      coords.push(
        [
          r.uid,
          r.tail ? "directed" : "center",
          r.qc || "",
          ...center,
          ...r.tail || blank,
          ...r.head || blank,
          ...physical?.unit || blank,
          physical?.length ?? "",
          row.index ?? ""
        ].join(",")
      );
    });
    if (!rows.length) throw Error("No matching particles.");
    return {
      rows,
      directed: rows.filter((r) => r.tail),
      motl: motl.join("\n"),
      axes: axes.join("\n"),
      coords: coords.join("\n")
    };
  }
  function spherePlanes(point, radius, spacing, box, emit) {
    const r = spacing.map((s) => radius / s);
    const lo = point.map((p, k) => Math.max(box[0][k], Math.ceil(p - r[k])));
    const hi = point.map((p, k) => Math.min(box[1][k], Math.floor(p + r[k]) + 1));
    const [w, h, d] = delta(hi, lo);
    if (Math.min(w, h, d) <= 0) return;
    if (w * h * d > 32e6) throw Error("Reduce radius or crop first.");
    for (let z = lo[2]; z < hi[2]; z++) {
      const mask = new Uint8Array(w * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (((lo[0] + x - point[0]) / r[0]) ** 2 + ((lo[1] + y - point[1]) / r[1]) ** 2 + ((z - point[2]) / r[2]) ** 2 <= 1)
            mask[y * w + x] = 1;
      emit(mask, z, [lo, hi]);
    }
  }
  function components(mask, size, origin, minSize = 1) {
    const [w, h] = size, plane = w * h, stack = [], out = [];
    for (let start = 0; start < mask.length; start++) {
      if (!mask[start]) continue;
      const push = (i) => {
        if (mask[i]) {
          mask[i] = 0;
          stack.push(i);
        }
      };
      push(start);
      let count = 0, X = 0, Y = 0, Z = 0;
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = Math.floor(p / w) % h, z = Math.floor(p / plane);
        count++;
        X += x;
        Y += y;
        Z += z;
        if (x) push(p - 1);
        if (x < w - 1) push(p + 1);
        if (y) push(p - w);
        if (y < h - 1) push(p + w);
        push(p - plane);
        push(p + plane);
      }
      if (count >= minSize)
        out.push({
          point: [X, Y, Z].map((v, k) => v / count + origin[k]),
          count
        });
      if (out.length > 1e4)
        throw Error("Too many components. Increase minimum size.");
    }
    return out;
  }
  function refineMask(mask, size, op, other) {
    const [w, h, d] = size, plane = w * h;
    if (other)
      return mask.map(
        (v, i) => Number(
          op === "Union" ? v || other[i] : op === "Intersection" ? v && other[i] : v && !other[i]
        )
      );
    if (op === "Invert") return mask.map((v) => 1 - v);
    if (op === "Open" || op === "Close") {
      const open = op === "Open";
      return refineMask(
        refineMask(mask, size, open ? "Erode" : "Dilate"),
        size,
        open ? "Dilate" : "Erode"
      );
    }
    const out = new Uint8Array(mask.length);
    const dilate = op === "Dilate";
    for (let i = 0; i < mask.length; i++) {
      const x = i % w, y = Math.floor(i / w) % h;
      if (dilate)
        out[i] = mask[i] || x && mask[i - 1] || x < w - 1 && mask[i + 1] || y && mask[i - w] || y < h - 1 && mask[i + w] || mask[i - plane] || mask[i + plane] || 0;
      else
        out[i] = Number(
          !!(mask[i] && x && x < w - 1 && y && y < h - 1 && mask[i + 1] && mask[i - 1] && mask[i + w] && mask[i - w] && mask[i - plane] && mask[i + plane])
        );
    }
    return out;
  }
  function* maskTiles([lo, hi], edge = 64) {
    for (let z = lo[2]; z < hi[2]; z += edge)
      for (let y = lo[1]; y < hi[1]; y += edge)
        for (let x = lo[0]; x < hi[0]; x += edge) {
          const a = [x, y, z];
          yield [a, a.map((n, k) => Math.min(n + edge, hi[k]))];
        }
  }
  const physicalDistance = (a, b, spacing) => Math.hypot(...a.map((x, k) => (x - b[k]) * spacing[k]));
  function tracePath(input, spacing, smooth) {
    const points = input.filter(
      (p, i) => !i || physicalDistance(p, input[i - 1], spacing) > 1e-7
    );
    if (!smooth || points.length < 3) return points;
    const path = [points[0]], lerp = (a, b, f) => a.map((v, k) => v + (b[k] - v) * f);
    for (let i = 1; i < points.length; i++) {
      const b = points[i - 1], c = points[i], a = points[i - 2] || lerp(c, b, 2), d = points[i + 1] || lerp(b, c, 2);
      const knot = (a2, b2) => Math.sqrt(physicalDistance(a2, b2, spacing));
      const l = knot(a, b), m = knot(b, c), r = knot(c, d);
      for (let k = 1; k <= 16; k++) {
        const t = m * k / 16, left = lerp(a, b, 1 + t / l), mid = lerp(b, c, t / m), right = lerp(c, d, (t - m) / r);
        path.push(
          lerp(
            lerp(left, mid, (t + l) / (l + m)),
            lerp(mid, right, t / (m + r)),
            t / m
          )
        );
      }
    }
    return path;
  }
  function resample(path, spacing, step) {
    if (!(Number.isFinite(step) && step > 0) || path.length < 2)
      throw Error("Choose a curve and positive spacing.");
    const samples = [];
    let length = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], segment = physicalDistance(a, b, spacing);
      if (!segment) continue;
      while (samples.length * step <= length + segment) {
        if (samples.length >= 1e4) throw Error("Increase spacing.");
        const f = (samples.length * step - length) / segment;
        samples.push({
          point: a.map((x, k) => x + (b[k] - x) * f),
          tangent: direction(a, b, spacing).unit,
          dist: samples.length * step
        });
      }
      length += segment;
    }
    if (!samples.length) throw Error("Degenerate curve.");
    return { samples, length };
  }
  function rescaleObjects(objects, factor) {
    if (!(factor > 0 && Number.isFinite(factor)))
      throw Error("Invalid coordinate scale");
    const point = (p) => p.map((x) => (x + 0.5) / factor - 0.5);
    return structuredClone(objects).map((o) => {
      identify(o);
      o.items = o.items.map((a) => a.map(point));
      for (const r of o.records)
        if (r.tail) {
          r.tail = point(r.tail);
          r.head = point(r.head);
          if (r.side) r.side = point(r.side);
        }
      if (!o.type) o.size /= factor;
      return o;
    });
  }
  function loftTriangles(rows, open) {
    if (rows.length < 2) throw Error("Draw at least two XY contours.");
    const n = rows[0].length, faces = [];
    if (n < (open ? 2 : 3) || rows.some(
      (a, i) => a.length !== n || a.some((p) => Math.abs(a[0][2] - p[2]) > 0.01) || i && a[0][2] <= rows[i - 1][0][2]
    ))
      throw Error("Use matching vertex counts and one XY contour per layer.");
    for (let j = 1; j < rows.length; j++)
      for (let i = 0; i < n - Number(!!open); i++) {
        const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n;
        faces.push([a, b, a + n], [b, b + n, a + n]);
      }
    return faces;
  }
  function nearestSurface(p, vertices, faces, spacing) {
    const dot2 = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0);
    const cross2 = (a, b) => a.map(
      (_, k) => a[(k + 1) % 3] * b[(k + 2) % 3] - a[(k + 2) % 3] * b[(k + 1) % 3]
    );
    const subtract = (a, b) => a.map((x, k) => x - b[k]);
    const rel = vertices.map((a) => a.map((x, k) => (x - p[k]) * spacing[k]));
    let best = null;
    for (const face of faces) {
      const tri = face.map((i) => rel[i]), [a, b, c] = tri;
      const normal = cross2(subtract(b, a), subtract(c, a)), len = Math.hypot(...normal);
      if (len < 1e-9) continue;
      const unit2 = normal.map((x) => x / len), d = dot2(a, unit2);
      if (best && Math.abs(d) >= best.distance) continue;
      let closest = unit2.map((x) => x * d);
      const edges = tri.map((x, i) => subtract(tri[(i + 1) % 3], x));
      if (edges.some(
        (edge, i) => dot2(normal, cross2(edge, subtract(closest, tri[i]))) < 0
      )) {
        let min = Infinity;
        edges.forEach((edge, i) => {
          const a2 = tri[i], u = Math.min(1, Math.max(0, -dot2(a2, edge) / dot2(edge, edge)));
          const q = a2.map((v, j) => v + u * edge[j]), dist = dot2(q, q);
          if (dist < min) {
            min = dist;
            closest = q;
          }
        });
      }
      const distance = Math.hypot(...closest);
      if (!best || distance < best.distance) best = { distance, unit: unit2, face };
    }
    if (!best) throw Error("Degenerate surface.");
    return best;
  }
  function createModel(ctx) {
    function modelStem() {
      return ctx.source().replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 110) || "Volume";
    }
    function particleCoordinates() {
      const offset = ctx.volume?.offsetXYZ ?? [0, 0, 0];
      const regions = ctx.items.map((roi, index) => {
        const [start, endExclusive] = roi.bounds;
        return {
          name: ctx.roiName(index),
          label: roi.label || "",
          folder: roi.folder,
          start,
          endExclusive,
          parentStartXYZ: ctx.toParent(start),
          parentEndExclusiveXYZ: ctx.toParent(endExclusive),
          shapeXYZ: ctx.lengths(roi.bounds),
          particles: []
        };
      });
      let row = 0;
      ctx.objects.forEach((o, objectIndex) => {
        if (o.type) return;
        o.items.forEach(([xyz2], instanceIndex) => {
          row++;
          const parentXYZ = xyz2.map((n, i) => n + offset[i]);
          ctx.items.forEach(({ bounds }, j) => {
            if (!ctx.inBounds(xyz2, bounds)) return;
            const roi = regions[j];
            roi.particles.push({
              particleRow: row,
              objectIndex,
              instanceIndex,
              object: o.name,
              instance: ctx.modId(o, instanceIndex),
              parentXYZ,
              volumeXYZ: xyz2,
              localXYZ: xyz2.map((n, i) => n - roi.start[i])
            });
          });
        });
      });
      return {
        source: ctx.source(),
        units: "zero-based XYZ voxel centers; start inclusive, end exclusive",
        formula: "parentXYZ = localXYZ + parentStartXYZ",
        volumeOffsetXYZ: offset,
        voxelSizeAngstrom: ctx.metric(),
        activeROI: ctx.crop ? regions[ctx.current]?.name : null,
        analysis: ctx.analysisBounds(),
        regions
      };
    }
    function nativeModel(includeCoordinates = true) {
      return JSON.stringify({
        ...includeCoordinates && ctx.items.length ? { roiCoordinates: particleCoordinates() } : {},
        format: "TomoSpace.Model",
        version: 2,
        source: ctx.source(),
        dimensions: ctx.D,
        spacing: ctx.metric(),
        offset: ctx.volume?.offsetXYZ ?? null,
        coordinates: "XYZ voxel centers",
        active: ctx.objects.indexOf(ctx.obj),
        instance: ctx.instance,
        objects: ctx.objects.map(identify)
      });
    }
    function validateModel(data) {
      if (data?.format !== "TomoSpace.Model" || ![1, 2].includes(data.version) || !Array.isArray(data.objects))
        throw Error("Invalid model format");
      if (JSON.stringify(data.dimensions) !== JSON.stringify(ctx.D))
        throw Error("Volume dimensions differ");
      const ids = /* @__PURE__ */ new Set();
      for (const o of data.objects) {
        if (!o || ![0, 1, 2].includes(o.type) || !["name", "base", "color"].every((k) => typeof o[k] === "string") || o.highlight !== void 0 && !/^#[\da-f]{6}$/i.test(o.highlight) || !/^#[\da-f]{6}$/i.test(o.color) || ![o.size, o.width].every((n) => Number.isFinite(n) && n > 0) || !["shown", "locked", "expanded"].every(
          (k) => typeof o[k] === "boolean"
        ) || !Number.isSafeInteger(o.next) || o.next < 1 || o.next > 1e12 || !Array.isArray(o.items) || !Array.isArray(o.names) || o.names.length !== o.items.length || o.names.some((n) => typeof n !== "string"))
          throw Error("Invalid object");
        for (const a of o.items)
          if (!Array.isArray(a) || !a.length || !o.type && a.length !== 1 || a.some(
            (p) => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)
          ))
            throw Error("Invalid geometry");
        validateRecords(o, ids);
      }
      return data;
    }
    function encodeMod(models = ctx.objects) {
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
              (n, k) => c.flt(20 + j * 12 + k * 4, n + (k === 2 ? 0 : 0.5))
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
    function decodeMod(buffer) {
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
              flt() - 0.5,
              flt() - 0.5,
              flt() - (flags & 1024 ? 0 : 0.5)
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
    function starSpacing() {
      const s = ctx.metric();
      if (!s.every((x) => Number.isFinite(x) && x > 0))
        throw Error("Set XYZ voxel size for RELION 5");
      return s;
    }
    function starValue(t) {
      if (!t || /[\r\n]/.test(t)) throw Error("Invalid tomogram name");
      if (!/[\s#'"]|^[_;]/.test(t) && !/^(data_|loop_|stop_)/i.test(t)) return t;
      const quote = t.includes("'") ? '"' : "'";
      if (t.includes(quote)) throw Error("Invalid quotes in tomogram name");
      return quote + t + quote;
    }
    function encodeStar(version) {
      const centered = version === 5, spacing = centered ? starSpacing() : null;
      const tomo = starValue(ctx.$("#starTomo").value.trim() || modelStem());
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
        ctx.objects.map((o) => o.starClass).filter((n) => Number.isSafeInteger(n) && n > 0)
      ), used = /* @__PURE__ */ new Set();
      let next = 1;
      for (const o of ctx.objects) {
        if (o.type || !o.items.length) continue;
        while (reserved.has(next) || used.has(next)) next++;
        const cls = reserved.has(o.starClass) && !used.has(o.starClass) ? o.starClass : next;
        used.add(cls);
        for (const [p] of o.items) {
          const xyz2 = p.map(
            (x, i) => centered ? (x - ctx.D[i] / 2) * spacing[i] : x
          );
          lines.push(
            [tomo, ...xyz2.map((n) => Number(n.toFixed(8))), cls].join(" ")
          );
        }
      }
      if (!used.size) throw Error("No particles");
      return new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
    }
    function readStar(text) {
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
          const tomo = row[name] ?? modelStem();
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
    function starModel(star, tomo) {
      const { groups, centered } = star, spacing = centered ? starSpacing() : null;
      const classes = /* @__PURE__ */ new Map(), palette = ["#56eed0", "#ffba67", "#8bb4ff", "#d9a6ff"];
      let outside = 0;
      for (const { xyz: xyz2, group, id } of groups.get(tomo)) {
        if (!classes.has(group))
          classes.set(
            group,
            ctx.demoObject(
              "Class " + group,
              0,
              palette[classes.size % palette.length],
              10
            )
          );
        const o = classes.get(group), n = ctx.appendInstance(o, true);
        if (Number.isSafeInteger(+group) && +group > 0) o.starClass = +group;
        const pt = xyz2.map(
          (x, k) => centered ? x / spacing[k] + ctx.D[k] / 2 : x
        );
        if (pt.some((x, k) => x < -0.5 || x > ctx.D[k] - 0.5)) outside++;
        if (id) o.names[n] = id;
        o.items[n].push(pt);
      }
      const notes = ["RELION " + (centered ? 5 : 3), tomo];
      if (outside) notes.push(outside + " outside volume");
      return {
        format: "TomoSpace.Model",
        version: 1,
        dimensions: ctx.D,
        objects: [...classes.values()],
        active: 0,
        instance: -1,
        notes
      };
    }
    function modelSnapshot() {
      return ctx.copy({
        objects: ctx.objects.map(identify),
        index: ctx.objects.indexOf(ctx.obj),
        instance: ctx.instance,
        modAnchor: ctx.modAnchor,
        modSelection: ctx.modSelection
      });
    }
    function modRemember() {
      ctx.changedModel();
      checkpoint(ctx.modHistory, modelSnapshot());
    }
    function stepModel$1(redo) {
      const prior = stepModel(ctx.modHistory, modelSnapshot, redo);
      if (!prior) return;
      ctx.changedModel();
      ctx.objects = prior.objects;
      ctx.modSelection = prior.modSelection;
      ctx.modAnchor = prior.modAnchor;
      ctx.modChoose(
        ctx.objects[prior.index] ?? null,
        prior.instance,
        false,
        null,
        true
      );
    }
    function modHit(v, x, y) {
      let hit = null, best = Infinity;
      if (ctx.crop || ctx.zRange) {
        const g = v.c.getContext("2d");
        g.save();
        ctx.clipCrop(g, v);
        const inside = g.isPointInPath(x, y);
        g.restore();
        if (!inside) return null;
      }
      for (const o of ctx.objects)
        if (o.shown)
          o.items.forEach((points, n) => {
            for (const point of points) {
              if (!ctx.inCrop(point)) continue;
              const [u, t, z] = ctx.modProject(v, point);
              if (Math.abs(z) > (o.type ? 0.55 : o.size)) continue;
              const r = o.type ? 0 : Math.max(
                4,
                Math.sqrt(o.size ** 2 - z * z) * ctx.currentScale(v)
              );
              const dist = Math.hypot(u - x, t - y);
              if (dist <= Math.max(8, r + o.width / 2 + 3) && dist < best) {
                best = dist;
                hit = { o, n, point };
              }
            }
          });
      return hit;
    }
    return {
      modelStem,
      particleCoordinates,
      nativeModel,
      validateModel,
      encodeMod,
      decodeMod,
      starSpacing,
      starValue,
      encodeStar,
      readStar,
      starModel,
      modelSnapshot,
      modRemember,
      stepModel: stepModel$1,
      modHit
    };
  }
  function expandSlab(profile, margins = [15, 15]) {
    const {
      lo,
      hi,
      cuts: [a, b]
    } = profile;
    const pad = (i) => Math.ceil((b - a) * margins[i] / 100);
    return [Math.max(lo, a - pad(0)), Math.min(hi, b + pad(1))];
  }
  function parseTags(text) {
    const tags = /* @__PURE__ */ new Map();
    for (const x of String(text).split(/[,\uFF0C;\uFF1B\u3001\n]/)) {
      const s = x.trim().normalize("NFC");
      if (s) tags.set(s.toLowerCase(), s);
    }
    return [...tags.values()];
  }
  function matchRecord(row, query) {
    const qc = row.review || {};
    if (query.project && row.project !== query.project || query.date && row.date !== query.date)
      return false;
    if (query.status === "done" && !qc.done || query.status === "pending" && qc.done || query.status === "offline" && row.status === "Ready")
      return false;
    if (query.text && ![row.name, row.alias, row.label, qc.note, ...row.tags || []].join(" ").toLowerCase().includes(query.text.toLowerCase()))
      return false;
    for (const [key, value] of Object.entries(query.qc || {}))
      if (value && (qc[key] || "—") !== value) return false;
    const tags = new Set((row.tags || []).map((x) => x.toLowerCase()));
    return !query.tags?.length || query.tags[query.any ? "some" : "every"]((x) => tags.has(x.toLowerCase()));
  }
  function csvRecord(values) {
    return values.map((value) => {
      let s = String(value ?? "");
      if (/^\s*[=+@-]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    }).join(",");
  }
  function createReview(ctx) {
    function changeReview() {
      const r = ctx.reviewNow();
      if (r.done) {
        r.done = false;
        ctx.editReview = null;
        ctx.syncReviewLock();
      }
      ctx.touchProject();
    }
    function reviewGrade() {
      const grade = ctx.reviewNow().grade;
      for (const b of document.querySelectorAll("#gradeBar [data-grade]"))
        b.setAttribute("aria-pressed", b.textContent === grade);
      ctx.syncReviewLock();
    }
    function galleryQC(tile) {
      tile.querySelector(".qcCheck")?.remove();
      const t = tile.entry, r = t.review || {}, status = document.createElement("span");
      status.className = "qcCheck";
      status.tabIndex = 0;
      const entries = [
        [
          "Thickness",
          r.slab && r.slab.method !== "Check" && ctx.startSpacing(t)?.[2] > 0 ? slabText(t) : ""
        ],
        ["Ice damage", r.ice],
        ["Alignment", r.quality]
      ];
      const full = entries.every(([, v]) => v);
      const flag = document.createElement("b"), tip = document.createElement("span");
      flag.textContent = "☷";
      flag.className = full ? "done" : "";
      tip.className = "qcTip";
      if (r.grade) {
        const dot2 = document.createElement("i");
        dot2.dataset.grade = r.grade;
        dot2.title = r.grade;
        status.append(dot2);
      }
      for (const [label, value] of entries) {
        const line = document.createElement("span"), mark = document.createElement("b");
        line.textContent = label + (value ? " · " + value : "");
        mark.textContent = value ? "✓" : "✕";
        mark.style.color = value ? "#60e19e" : "#ff7076";
        line.append(mark);
        tip.append(line);
      }
      if (r.done) {
        const check = document.createElement("em");
        check.textContent = "✓";
        check.title = "Done";
        status.append(check);
      }
      status.append(flag, tip);
      tile.append(status);
    }
    function freshPose(s) {
      return {
        angles: [0, 0, 0],
        pivot: s.position.slice(),
        offset: 0,
        pan: [0, 0],
        zoom: 1
      };
    }
    function reviewOf(t) {
      const r = t.review ??= { marks: [], shots: [] };
      if (!r.pose && t.stack) r.pose = freshPose(t.stack);
      return r;
    }
    function autoSlab(t, margin) {
      const p = t.qProfile;
      reviewOf(t).slab = p ? { cuts: expandSlab(p, margin), method: p.weak ? "Check" : "Auto" } : null;
    }
    function slabText(t) {
      const slab = t.review?.slab;
      if (!slab) return "Unavailable";
      const [a, b] = slab.cuts, z = ctx.startSpacing(t)?.[2];
      return slab.method === "Check" ? "Weak · set bounds" : (z > 0 ? ctx.rvRound((b - a) * z / 10) + " nm" : b - a + " vox") + " · " + slab.method;
    }
    function setReviewCut(i, value) {
      const t = ctx.tomos[ctx.browsing], slab = ctx.reviewNow().slab;
      if (ctx.lockedReview() || !slab || !Number.isFinite(value)) {
        ctx.drawReviewSlab();
        return;
      }
      const [a, b] = slab.cuts;
      const next = ctx.clamp(
        Math.round(value),
        i ? a + 1 : 0,
        i ? t.stack.shape[2] : b - 1
      );
      if (next === slab.cuts[i] && slab.method === "Manual") return;
      slab.cuts[i] = next;
      slab.method = "Manual";
      changeReview();
      ctx.drawReviewSlab();
    }
    function rvState(t) {
      const s = t.stack, pose = reviewOf(t).pose, mode = ctx.viewMode;
      const angles = mode === 4 ? pose.angles : mode === 3 ? s.angles : [
        [0, 0, 0],
        [-90, 0, 0],
        [-90, 0, -90]
      ][mode];
      const xyz2 = mode === 4 ? ctx.rvFrame.center : mode === 3 ? s.shape.map((n) => (n - 1) / 2) : s.position.map(
        (n, i) => i === ctx.viewPlanes[mode][2] ? n : Math.floor(s.shape[i] / 2)
      );
      const axis = mode === 4 ? ctx.rvFrame.u : mode === 3 ? null : s.shape.map((_, i) => Number(i === ctx.viewPlanes[mode][0]));
      const spacing = ctx.startSpacing(t) || [], step = axis && Math.hypot(...axis.map((a, i) => a ? spacing[i] * a : 0)) / 10;
      const physical = step > 0 && Number.isFinite(step);
      const voxPerPixel = mode === 4 ? ctx.rvFrame.fx : mode === 3 ? null : s.shape[ctx.viewPlanes[mode][0]] / ctx.viewXY.width / ctx.reviewZoom();
      return {
        tomo: t.name,
        source: t.originalName,
        index: ctx.browsing + 1,
        mode,
        plane: ["XY", "XZ", "YZ", "Volume", "Slicer"][mode],
        xyz: xyz2.slice(),
        parentXYZ: xyz2.map((x, i) => x + (s.offsetXYZ?.[i] || 0)),
        coordinateConvention: "XYZ zero-based voxel centers; angles degrees; position voxels; zoom relative to fit",
        angles: angles.slice(),
        position: mode === 4 ? pose.offset : mode === 3 ? null : s.position[ctx.viewPlanes[mode][2]],
        zoom: ctx.reviewZoom(),
        volumeSettings: mode === 3 ? structuredClone(ctx.volumeOptions()) : null,
        pose: structuredClone(pose),
        cursor: s.position.slice(),
        projection: s.angles.slice(),
        spacing: spacing.slice(),
        shape: s.shape.slice(),
        sampleGrid: mode === 3 ? [s.projection.w, s.projection.h, s.projection.d] : [s.w, s.h, s.shape[2]],
        preview: !s.full || mode === 3,
        unit: physical ? "nm" : "vox",
        unitsPerPixel: mode === 3 ? null : voxPerPixel * (physical ? step : 1),
        imageSize: [ctx.viewXY.width, ctx.viewXY.height],
        created: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    function rvTitle(m) {
      return m.plane + " · XYZ " + m.xyz.map(ctx.rvRound).join(", ") + (m.parentXYZ?.some((a, i) => a !== m.xyz[i]) ? " · Parent " + m.parentXYZ.map(ctx.rvRound).join(", ") : "") + " · Pos " + (m.position == null ? "—" : ctx.rvRound(m.position)) + " · " + ctx.rvRound(m.zoom) + "×";
    }
    function rvAngles(m) {
      return "Angles X/Y/Z " + m.angles.map(ctx.rvRound).join(" / ") + "°" + (m.preview ? " · Preview " + m.sampleGrid.join("×") : "");
    }
    function qcText(t) {
      const r = t.review;
      if (!r) return "";
      return [
        r.done ? "Done" : "",
        r.grade,
        r.thicknessRating ? "Thickness rating " + r.thicknessRating : "",
        r.slab ? "Z thickness " + slabText(t) : "",
        r.quality ? "Alignment " + r.quality : "",
        r.ice ? "Ice " + r.ice : "",
        r.decision,
        r.note
      ].filter(Boolean).join(" · ");
    }
    return {
      changeReview,
      reviewGrade,
      galleryQC,
      freshPose,
      reviewOf,
      autoSlab,
      slabText,
      setReviewCut,
      rvState,
      rvTitle,
      rvAngles,
      qcText
    };
  }
  function createGallery(ctx) {
    async function warmGallery() {
      ctx.warming = true;
      ctx.warmAbort = ctx.appState.previews.begin();
      const signal = ctx.warmAbort.signal, budget = ctx.appState.previews.share(ctx.tomos.length), tiles = ctx.gridXY.children;
      const tasks = ctx.appState.previews.queue(
        signal,
        (tile) => Number(tile.entry.stamp?.split(",")[0]) || Infinity,
        load
      );
      async function load(tile) {
        const t = tile.entry;
        try {
          const file = (t === ctx.currentTomo && ctx.volume?.file instanceof Blob) ? ctx.volume.file : await entryFile(
            t,
            signal,
            (f) => tileStatus(tile, 0.04 + 0.31 * f)
          );
          if (signal.aborted) return;
          const start = t.index != null ? 0.35 : 0.04;
          const stack = await decodeGalleryStack(
            file,
            ctx.appState.previews.share(ctx.tomos.length),
            signal,
            (f) => tileStatus(tile, start + (0.98 - start) * f)
          );
          if (signal.aborted) return;
          for (const [name, field, count] of [["viewPosition", "position", 3], ["viewAngles", "angles", 3]]) {
            const values = t[name];
            if (Array.isArray(values) && values.length === count && values.every((v, i) => Number.isFinite(v) && (field === "angles" || Number.isInteger(v) && v >= 0 && v < stack.shape[i])))
              stack[field] = values.slice();
          }
          t.stack = stack;
          tileStatus(tile, 1);
          ctx.syncGallerySelection();
          if (ctx.browsing >= 0) {
            const list = ctx.chosenViews(), pos = list.indexOf(ctx.browsing);
            ctx.$("#galleryNext").disabled = pos === list.length - 1;
            ctx.$("#galleryPrev").disabled = pos === 0;
            ctx.$("#galleryIndex").textContent = pos + 1 + " / " + list.length;
            ctx.galleryTitle(ctx.$("#viewName"), ctx.browsing, list);
          }
        } catch (err) {
          if (!signal.aborted) {
            tile.title = err.message;
            tileStatus(tile, -1);
          }
        }
      }
      try {
        for (const tile of tiles) {
          if (!tile?.entry) continue;
          ctx.appState.previews.retain(tile.entry, budget);
          tileStatus(tile, 0);
        }
        ctx.syncGallerySelection();
        for (let i = 0; ; i++) {
          if (i >= tiles.length) {
            ctx.$("#summaryTab").disabled = !ctx.tomos.some((t) => t.cover);
            await tasks.drain();
            if (i >= tiles.length) break;
          }
          const tile = tiles[i];
          if (!tile?.entry) continue;
          if (ctx.local?.streaming) for (let n = i; n < Math.min(i + 4, tiles.length); n++) {
            const t = tiles[n]?.entry;
            if (!t) continue;
            if (!t.streamHeader && !t.readingHeader && t.index != null) {
              const row = n;
              ctx.inspectInput(t).then(() => {
                if (!signal.aborted && ctx.tomos[row] === t && !ctx.$("#startPage").hidden) ctx.drawStartRow(t, row);
              }).catch(() => {
              });
            }
          }
          if (signal.aborted) return;
          const entry = tile.entry, plate = tile.firstChild;
          if (!tile.done)
            try {
              await prepareMiddle(entry, plate, signal);
              if (signal.aborted) return;
              tile.done = true;
              ctx.$("#summaryTab").disabled = false;
              const badge = document.createElement("span");
              badge.textContent = tile.dataset.number;
              plate.append(badge);
              if (ctx.mdocs.length) entry.mdoc = matchMdoc(entry);
              if (!ctx.$("#startPage").hidden) ctx.drawStartRow(entry, i);
            } catch (err) {
              tile.title = err.message;
              plate.textContent = "Unavailable";
              tileStatus(tile, -1);
              continue;
            }
          if (entry.stack?.remote) tileStatus(tile, 1);
          if (!entry.stack) {
            tileStatus(tile, 0.04);
            tasks.add(tile);
          }
          tile.disabled = false;
        }
        ctx.$("#summaryTab").disabled = !ctx.tomos.some((t) => t.cover);
        ctx.syncGallerySelection();
        if (!ctx.binEdited && !ctx.$("#startPage").hidden && !ctx.$("#startTools").contains(document.activeElement))
          ctx.refreshStart();
      } finally {
        if (signal.aborted) await tasks.drain();
        ctx.warmAbort = null;
        ctx.warming = false;
        ctx.$("#galleryTotal").textContent = ctx.tomos.length + " tomograms";
        ctx.syncGallerySelection();
      }
    }
    async function decodeGalleryStack(file, budget, signal, progress, original = false) {
      const workerCode = document.getElementById("science").textContent + "\nconst {chunk,readMRC,voxel}=Science;\n" + [
        ctx.buildStack,
        ctx.buildProjection,
        ctx.densityProfile,
        ctx.fitDensityProfile,
        ctx.reviewProfile
      ].map((fn) => fn.toString()).join("\n") + `
 onmessage=async({data:{file,budget,original}})=>{
  try{
   const v=await readMRC(file,f=>postMessage({fraction:f*(original?1:.6)}))
   if(original){postMessage({stack:v},v.blocks.map(b=>b.buffer));return}
   const stack=await buildStack(v,budget,f=>postMessage({fraction:.6+f*.4}))
   stack.rawProfile=reviewProfile({shape:v.shape,full:v})
   stack.bytes=stack.data?.byteLength??v.blocks.reduce((sum,b)=>sum+b.byteLength,0)
   buildProjection(stack,Math.min(budget/12,5000000))
   const buffers=stack.data?[stack.data.buffer]:v.blocks.map(b=>b.buffer)
   postMessage({stack},[...buffers,stack.projection.samples.buffer])
  }catch(err){postMessage({error:err.message})}
 }`;
      const url = URL.createObjectURL(
        new Blob([workerCode], { type: "text/javascript" })
      );
      const worker = new Worker(url);
      let cancel;
      try {
        return await new Promise((resolve, reject) => {
          cancel = () => reject(Error("Cancelled"));
          if (signal.aborted) return cancel();
          signal.addEventListener("abort", cancel);
          worker.onerror = (e) => reject(Error(e.message));
          worker.onmessage = ({ data }) => {
            if (data.error) reject(Error(data.error));
            else if (data.stack) resolve(data.stack);
            else progress(data.fraction);
          };
          worker.postMessage({ file, budget, original });
        });
      } finally {
        signal.removeEventListener("abort", cancel);
        worker.terminate();
        URL.revokeObjectURL(url);
      }
    }
    async function prepareMiddle(entry, plate, signal) {
      if (!entry.cover && ctx.local?.streaming) await ctx.compactCover(entry, signal);
      if (!entry.cover) {
        const { shape, spacing, z, raw, lo, gain, binTag } = await ctx.readMRC(
          await middleFile(entry, signal),
          null,
          true
        );
        const [w, h] = shape, scale2 = Math.min(1, 1800 / Math.max(w, h));
        const canvas2 = document.createElement("canvas");
        const W = canvas2.width = Math.max(1, Math.round(w * scale2)), H = canvas2.height = Math.max(1, Math.round(h * scale2));
        const graphics = canvas2.getContext("2d"), pixels = graphics.createImageData(W, H);
        for (let y = 0, n = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            let sum = 0, count = 0;
            for (let j = Math.floor(y * h / H); j < Math.floor((y + 1) * h / H); j++)
              for (let k = Math.floor(x * w / W); k < Math.floor((x + 1) * w / W); k++) {
                const v = raw[(h - 1 - j) * w + k];
                if (Number.isFinite(v)) {
                  sum += v;
                  count++;
                }
              }
            const g = (sum / count - lo) * gain;
            pixels.data[n++] = g;
            pixels.data[n++] = g;
            pixels.data[n++] = g;
            pixels.data[n++] = 255;
          }
        graphics.putImageData(pixels, 0, 0);
        const blob = await ctx.pngBlob(canvas2);
        entry.cover = { blob, shape, spacing, z, binTag };
      }
      const img = await createImageBitmap(entry.cover.blob);
      const scale = Math.min(
        1,
        (ctx.tomos.length <= 3 ? 960 : Math.max(96, Math.min(440, Math.sqrt(16e6 / ctx.tomos.length)))) / Math.max(img.width, img.height)
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      plate.replaceChildren(canvas);
    }
    async function entryFile(entry, signal, onProgress, reconcileHeader) {
      let f;
      if (entry.index != null) {
        const result = await new window.VolumeAPI(ctx.local.key).full(entry.index, signal);
        if (!result.ok)
          throw Error("Cannot read " + entry.name + " (" + result.status + ")");
        let stream = result.body;
        const size = Number(result.headers.get("Content-Length"));
        if (onProgress && size) {
          let bytes = 0;
          stream = stream.pipeThrough(
            new TransformStream({
              transform(data, c) {
                bytes += data.byteLength;
                onProgress(bytes / size);
                c.enqueue(data);
              }
            })
          );
        }
        f = new File([await new Response(stream).blob()], entry.name, {
          lastModified: Number(result.headers.get("X-Modified"))
        });
      } else f = entry.handle ? await entry.handle.getFile() : entry.file;
      if (reconcileHeader) f = reconcileHeader(f, [f.size, f.lastModified].join());
      const stamp = [f.size, f.lastModified].join();
      if (entry.stamp && entry.stamp !== stamp)
        throw Error("File changed · Add it again");
      entry.stamp = stamp;
      return f;
    }
    async function middleFile(entry, signal) {
      if (entry.index == null) return entryFile(entry, signal);
      const file = {
        slice: (a, b) => ({
          arrayBuffer: async () => {
            const res = await new window.VolumeAPI(ctx.local.key).range(entry.index, a, b, signal);
            if (!res.ok) throw Error("Cannot read slice");
            file.size = Number(res.headers.get("X-File-Size"));
            const stamp = [file.size, res.headers.get("X-Modified")].join();
            if (entry.stamp && entry.stamp !== stamp)
              throw Error("File changed · Add it again");
            entry.stamp = stamp;
            return res.arrayBuffer();
          }
        })
      };
      return file;
    }
    function tileStatus(tile, f) {
      if (!tile?.entry) return;
      const ready = !!tile.entry.stack;
      tile.style.setProperty("--alpha", ready ? 1 : 0.25 + 0.74 * Math.max(0, f));
      tile.querySelector(".progress").textContent = ready ? tile.entry.stack.remote ? "Preview" : tile.entry.stack.full ? "✓ Ready" : "Preview" : f < 0 ? "Unavailable" : Math.floor(99 * f) + "%";
      const nav = tile.querySelector(".cardNav");
      nav.tabIndex = ready ? 0 : -1;
      nav.setAttribute("aria-disabled", !ready);
    }
    function matchMdoc(t) {
      if (!t.cover || t.previous) return;
      const name = ctx.mdocStem(t.originalName);
      const hits = ctx.mdocs.map((record) => {
        const keys = [record.name, record.imagefile || ""].map(ctx.mdocStem);
        const parts = keys.filter(
          (k) => k && name.split(k).some(
            (_, i, a) => i < a.length - 1 && !/[a-z0-9]$/.test(a[i]) && !/^[a-z0-9]/.test(a[i + 1])
          )
        );
        return {
          record,
          score: Math.max(
            0,
            ...parts.map((k) => k === name ? 1e6 : k.length)
          )
        };
      }).filter((h2) => h2.score).sort((a, b) => b.score - a.score);
      if (!hits.length) return;
      if (hits[1]?.score === hits[0].score) return { note: "Ambiguous MDOC" };
      const r = hits[0].record, p = Number(r.pixelspacing), camera2 = Number(r.binning || 1);
      const [w, h] = (r.imagesize || "").split(/\s+/).map(Number), [x, y] = t.cover.shape;
      const near = (n) => Number.isFinite(n) && n >= 0.99 && Math.abs(n - Math.round(n)) <= 0.01 * n ? Math.round(n) : 0;
      const spacing = ctx.startDraft(t).spacing || ctx.startSpacing(t);
      const [vx, vy] = spacing, placeholder = !(vx > 0 && vy > 0) || vx === 1 && vy === 1 && p !== 1 && !ctx.startDraft(t).spacing && !t.calibration;
      const viaVoxel = near(vx / p), viaSize = near(w / x);
      const factor = placeholder ? viaSize === near(h / y) ? viaSize : 0 : viaVoxel === near(vy / p) ? viaVoxel : 0;
      if (!factor || !(p > 0 && Number.isFinite(p)) || !(camera2 > 0 && Number.isFinite(camera2)))
        return { note: r.name + " · Check voxel size" };
      const input = near(factor * camera2);
      if (!input) return { note: r.name + " · Check binning" };
      return {
        input,
        spacing: placeholder ? Array(3).fill(p * factor) : void 0,
        note: r.name + " · " + (placeholder ? "ImageSize" : "Voxel") + " · " + p + " Å · camera " + camera2 + "×"
      };
    }
    function inferredSpacing(t, d) {
      return t.mdoc?.input && (d.input || ctx.binInfo(t)) === t.mdoc.input ? t.mdoc.spacing : void 0;
    }
    return {
      warmGallery,
      decodeGalleryStack,
      prepareMiddle,
      entryFile,
      middleFile,
      tileStatus,
      matchMdoc,
      inferredSpacing
    };
  }
  function createOverlays(ctx) {
    function drawMeasure(v) {
      if (ctx.measuring && ctx.ruler && (!v.a || ctx.ruler.space)) {
        projectMeasure(v);
        return;
      }
      if (!ctx.measuring || !v.a || !ctx.samePlane(v)) return;
      const {
        g,
        c,
        transform: { x, y, l, u },
        a: [i, j]
      } = v;
      const {
        start: [a, b],
        end: [d, e],
        box,
        waiting
      } = ctx.ruler;
      if ([a, d].some((n) => n < l[i] || n > u[i]) || [b, e].some((n) => n < l[j] || n > u[j]))
        return;
      const x1 = x(a), x2 = x(d), y1 = y(b), y2 = y(e), left = Math.min(x1, x2), top = Math.min(y1, y2);
      const caption = ctx.measureText(ctx.ruler);
      v.readout = caption;
      g.save();
      g.lineWidth = 2;
      g.strokeStyle = "#fa83ed";
      g.fillStyle = "#fa83ed";
      g.shadowColor = "#181022";
      g.shadowBlur = 3;
      if (box) {
        g.fillStyle = "#f77ee31c";
        g.fillRect(x1, y1, x2 - x1, y2 - y1);
        g.strokeRect(x1, y1, x2 - x1, y2 - y1);
      }
      if (box || waiting) g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#ffabf3";
      for (const [px, py] of box ? [
        [x1, y1],
        [x1, y2],
        [x2, y1],
        [x2, y2]
      ] : [
        [x1, y1],
        [x2, y2]
      ]) {
        g.beginPath();
        g.arc(px, py, 4, 0, Math.PI * 2);
        g.fill();
      }
      g.shadowBlur = 0;
      g.font = "bold 12px Consolas, monospace";
      const width = g.measureText(caption).width + 14;
      const tx = ctx.clamp(
        box ? left : (x1 + x2 - width) / 2,
        3,
        c.width - width - 3
      );
      const ty = ctx.clamp(
        box ? top >= 27 ? top - 25 : top + 6 : (y1 + y2) / 2 - 25,
        3,
        c.height - 23
      );
      g.fillStyle = "#28152cf5";
      g.fillRect(tx, ty, width, 20);
      g.fillStyle = "#ffb0f4";
      g.fillText(caption, tx + 7, ty + 14);
      g.restore();
    }
    function drawPolygon(v) {
      const draft = ctx.polygonDraft;
      if (!draft || draft.view !== v || draft.center !== ctx.P[v.a[2]]) return;
      const {
        g,
        transform: { x, y }
      } = v;
      g.save();
      g.lineWidth = 2;
      g.strokeStyle = draft.erase ? "#fd6584" : draft.layer.color;
      g.fillStyle = g.strokeStyle;
      g.beginPath();
      for (const [a, b] of draft.points) g.lineTo(x(a), y(b));
      g.stroke();
      for (const [a, b] of draft.points) g.fillRect(x(a) - 3, y(b) - 3, 6, 6);
      g.restore();
    }
    function modelOverlay(v) {
      if (!ctx.modOn || ctx.modSource !== ctx.volume) return;
      const g = v.c.getContext("2d"), scale = v === ctx.oblique ? v.screen.s : v.transform.s;
      g.save();
      g.lineJoin = "round";
      if (ctx.crop || ctx.zRange) ctx.clipCrop(g, v);
      for (const o of ctx.objects)
        if (o.shown)
          o.items.forEach((a, i) => {
            if (!ctx.visibleGeometry(a)) return;
            const selected = ctx.modSelection.has(a), path = o.type === 1 && o.smooth ? tracePath(a, ctx.metric().map((x2) => x2 > 0 ? x2 : 1), true) : a, pts = path.map((p) => ctx.modProject(v, p)), highlight = ctx.highlightFor(o);
            const [x, y, z] = pts[0];
            g.strokeStyle = o.color;
            g.fillStyle = o.color;
            g.lineWidth = o.width;
            g.beginPath();
            if (!o.type) {
              if (Math.abs(z) > o.size) return;
              const r = !document.querySelector("#pickRadius").checked ? 3 : Math.max(4, Math.sqrt(o.size ** 2 - z * z) * scale);
              g.arc(x, y, r, 0, 7);
              if (!selected && document.querySelector("#pickIDs").checked) g.fillText(ctx.modId(o, i), x + r + 5, y);
              g.stroke();
              if (selected) {
                g.beginPath();
                g.strokeStyle = highlight;
                g.lineWidth = 1.5;
                g.arc(x, y, r + 2.5 + o.width / 2, 0, 7);
                g.stroke();
                if (o !== ctx.obj || i !== ctx.instance) return;
                g.font = "bold 12px Consolas";
                g.fillStyle = "#101b24";
                const w = Math.min(
                  g.measureText(ctx.modId(o, i)).width + 9,
                  v.c.width
                );
                const left = ctx.clamp(
                  x + r + 6 + w > v.c.width ? x - r - w - 6 : x + r + 6,
                  0,
                  v.c.width - w
                );
                g.fillRect(left, y - 10, w, 19);
                g.fillStyle = o.color;
                g.fillText(ctx.modId(o, i), left + 4, y + 4, w - 8);
              }
            } else {
              const visible = (p, j) => ctx.inCrop(path[j]) && Math.abs(p[2]) <= 0.55;
              pts.forEach((p, j) => {
                if (visible(p, j) && j && visible(pts[j - 1], j - 1))
                  g.lineTo(p[0], p[1]);
                else g.moveTo(p[0], p[1]);
              });
              if (o.type === 2 && !o.open && pts.every(visible) && !(selected && ctx.drawingModel))
                g.closePath();
              g.stroke();
              if (selected) g.fillStyle = highlight;
              if (selected)
                pts.forEach((p, j) => {
                  if (!visible(p, j) || path !== a && j % 16) return;
                  g.fillRect(p[0] - 3, p[1] - 3, 6, 6);
                  if (a[path === a ? j : j / 16] === ctx.modVertex) {
                    g.strokeStyle = highlight;
                    g.lineWidth = 2;
                    g.beginPath();
                    g.arc(p[0], p[1], 7, 0, 7);
                    g.stroke();
                  }
                });
            }
          });
      ctx.drawAnnotation(v, g);
      g.restore();
    }
    function projectMeasure(v) {
      const { g, c } = v, m = ctx.ruler, [l, u] = ctx.viewBox();
      const point = ([a2, b2]) => {
        const [i, j, k2] = m.v.a, p = [];
        p[i] = a2;
        p[j] = b2;
        p[k2] = m.depth + 0.5;
        return p;
      };
      const endpoints = m.space ? [m.start, m.end] : [point(m.start), point(m.end)];
      if (endpoints.some((p) => p.some((x2, i) => x2 < l[i] || x2 > u[i]))) return;
      const project = (p) => v.a ? [v.transform.x(p[v.a[0]]), v.transform.y(p[v.a[1]])] : v.project(p);
      const [a, b] = endpoints.map(project), k = v.a?.[2];
      const on = (p) => !v.a || Math.floor(p[k]) === ctx.P[k];
      const caption = (m.space ? "3D · " : "") + ctx.measureText(m);
      v.readout = caption;
      g.save();
      g.strokeStyle = "#fa83ed";
      g.lineWidth = 2;
      g.shadowColor = "#2e1631";
      g.shadowBlur = 3;
      if (m.box) {
        const [x2, y2] = m.start, [X, Y] = m.end;
        g.beginPath();
        for (const q of m.sliceFrame ? ctx.sliceCorners(m) : [
          [x2, y2],
          [x2, Y],
          [X, Y],
          [X, y2]
        ].map(point))
          g.lineTo(...project(q));
        g.closePath();
        g.stroke();
      }
      if (m.box || m.waiting || !endpoints.every(on)) g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      g.stroke();
      g.setLineDash([]);
      function dot2(p, fill, r) {
        const [x2, y2] = project(p);
        g.beginPath();
        g.arc(x2, y2, r, 0, 2 * Math.PI);
        g.fillStyle = fill ? "#ffaff5" : "#27182b";
        g.fill();
        g.stroke();
      }
      for (const p of endpoints) dot2(p, on(p), 4);
      if (v.a && m.start[k] !== m.end[k]) {
        const t = (ctx.P[k] + 0.5 - m.start[k]) / (m.end[k] - m.start[k]);
        if (t > 0 && t < 1)
          dot2(
            m.start.map((n, i) => n + t * (m.end[i] - n)),
            true,
            3
          );
      }
      g.font = "bold 12px Consolas,monospace";
      g.shadowBlur = 0;
      const width = Math.min(c.width - 6, g.measureText(caption).width + 12);
      const x = ctx.clamp((a[0] + b[0] - width) / 2, 3, c.width - width - 3), y = ctx.clamp((a[1] + b[1]) / 2 - 27, 3, c.height - 23);
      g.fillStyle = "#28152cf5";
      g.fillRect(x, y, width, 20);
      g.fillStyle = "#ffb0f4";
      g.fillText(caption, x + 6, y + 14, width - 12);
      g.restore();
    }
    function drawGuides() {
      for (const v of ctx.views) {
        const { c } = v, w = c.width, h = c.height;
        if (!v.guide) {
          const svg2 = v.guide = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg"
          );
          svg2.classList.add("zGuide");
          c.after(svg2);
          let hold;
          svg2.onpointerdown = (e) => {
            if (!ctx.profile || ctx.cutDrag !== null || ctx.drag || e.button !== 0)
              return;
            const { cut, step: step2, vertical } = e.target.dataset;
            if (cut == null) return;
            e.preventDefault();
            e.stopPropagation();
            ctx.cutDrag = +cut;
            hold = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              z: ctx.profile.cuts[ctx.cutDrag],
              step: +step2,
              vertical: vertical === "true"
            };
            svg2.setPointerCapture(e.pointerId);
          };
          svg2.onpointermove = (e) => {
            if (hold?.id !== e.pointerId) return;
            const delta2 = hold.vertical ? e.clientY - hold.y : e.clientX - hold.x;
            ctx.editCut(ctx.cutDrag, hold.z + delta2 / hold.step);
          };
          svg2.onlostpointercapture = (e) => {
            if (hold?.id !== e.pointerId) return;
            hold = null;
            ctx.cutDrag = null;
            if (ctx.slabIndex >= 0) ctx.selectSlab(ctx.slabIndex, false);
          };
        }
        const svg = v.guide;
        if (!ctx.volume || !ctx.profile || !ctx.$("#slabPanel").open || !c.clientWidth || ctx.oblique.on) {
          if (svg.firstChild) svg.replaceChildren();
          continue;
        }
        const { cuts, lo, hi } = ctx.profile, [l, u] = ctx.viewBox(), step = (w - 32) / (hi - lo), X = (z) => 16 + (z - lo) * step;
        let html = "";
        const handle = (i, d, scale, label, x, y, vertical = false) => {
          const color = ctx.guideColors[i];
          html += '<g stroke="' + color + '" fill="none"><path d="' + d + '" stroke-dasharray="6 3" stroke-width="1.6"/><rect x="' + x + '" y="' + y + '" width="58" height="17" rx="4" fill="#10151c"/><text stroke="none" fill="' + color + '" x="' + (x + 5) + '" y="' + (y + 12) + '">' + label + "</text>";
          const attrs = ' data-vertical="' + vertical + '" data-cut="' + i + '" data-step="' + scale + '" style="pointer-events:all;cursor:' + (vertical ? "ns" : "ew") + '-resize"';
          html += '<path d="' + d + '" fill="none" stroke="transparent" stroke-width="10"' + attrs.replace("events:all", "events:stroke") + '/><rect x="' + x + '" y="' + y + '" width="58" height="17" fill="transparent" stroke="none"' + attrs + "/></g>";
        };
        if (v === ctx.views[0] || !v.a) {
          html += '<path stroke="#11202c" stroke-width="9" d="M16 13H' + (w - 16) + '"/><path stroke="#97a8bc" d="M16 13H' + (w - 16) + '"/><circle cx="' + X(ctx.P[2] + 0.5) + '" cy="13" r="3" fill="#71ffe7"/>';
        }
        cuts.forEach((z, i) => {
          const text = "Z " + z;
          if (v === ctx.views[0] || !v.a) {
            const x = X(z);
            handle(
              i,
              "M" + x + " 4V24",
              step,
              text,
              ctx.clamp(x - (i ? 0 : 58), 1, w - 59),
              i ? 16 : 1
            );
          }
          if (!v.a && (z < l[2] || z > u[2])) return;
          if (!v.a && v.project && Math.abs(v.basis[2][1]) > 1e-3) {
            const corners = [
              [l, l],
              [l, u],
              [u, u],
              [u, l]
            ].map(([a, b]) => v.project([a[0], b[1], z]).slice(0, 2));
            const [x, y] = corners[0];
            handle(
              i,
              "M" + corners.join("L") + "Z",
              v.basis[2][1],
              text,
              ctx.clamp(x, 2, w - 60),
              ctx.clamp(y, 34, h - 18),
              true
            );
          } else if (v.a?.[1] === 2 && v.transform) {
            const y = v.transform.y(z), outside = z < l[2] || z > u[2];
            handle(
              i,
              outside ? "" : "M0 " + y + "H" + w,
              -v.transform.s,
              (outside ? z < l[2] ? "↓" : "↑" : "") + text,
              i ? w - 61 : 3,
              ctx.clamp(y - 9, 1, h - 18),
              true
            );
          }
        });
        svg.innerHTML = html;
      }
    }
    function drawSlabs() {
      drawGuides();
      const c = ctx.$("#zPlot"), g = c.getContext("2d");
      g.clearRect(0, 0, c.width, c.height);
      const unavailable = !ctx.profile;
      for (const el of document.querySelectorAll("#zCuts input,#zRows button"))
        el.disabled = unavailable;
      ctx.$("#zNote").textContent = unavailable ? (ctx.volume?.streaming && ctx.D[2] >= 3 ? "Loading Z density profile…" : "At least three Z slices required.") : ctx.profile.manual ? "Manual boundaries" : ctx.profile.weak ? "Weak contrast · equal thirds" : "Estimated from XY samples";
      if (!ctx.profile) {
        for (const b of document.querySelectorAll("#zRows button"))
          b.textContent = "—";
        return;
      }
      const { lo, hi, cuts, mean, spread } = ctx.profile, edges = [lo, ...cuts, hi], X = (z) => 10 + 420 * (z - lo) / (hi - lo);
      for (const [i, btn] of [
        ...document.querySelectorAll("#zRows button")
      ].entries()) {
        const on = i === ctx.slabIndex;
        btn.classList.toggle("on", on);
        btn.disabled = edges[i] === edges[i + 1];
        const nm = (edges[i + 1] - edges[i]) * ctx.metric()[2] / 10;
        btn.textContent = "Slab " + (i + 1) + " · Z " + edges[i] + "–" + (edges[i + 1] - 1) + " · " + (nm > 0 && Number.isFinite(nm) ? Number(nm.toPrecision(4)) + " nm" : "— nm");
        g.fillStyle = on ? "#205348" : ["#172637", "#111923", "#172637"][i];
        g.fillRect(X(edges[i]), 0, X(edges[i + 1]) - X(edges[i]), 164);
      }
      for (const [i, data] of [mean, spread].entries()) {
        const a = Math.min(...data), b = Math.max(...data);
        g.beginPath();
        g.lineWidth = 2;
        g.strokeStyle = i ? "#ffbc76" : "#71e7d5";
        data.forEach(
          (v, j) => g.lineTo(
            X(lo + j + 0.5),
            72 + 77 * i - (b === a ? 30 : 60 * (v - a) / (b - a))
          )
        );
        g.stroke();
      }
      cuts.forEach((z, i) => {
        const el = ctx.$("#cut" + i);
        el.value = z;
        el.min = i ? cuts[0] + 1 : lo;
        el.max = i ? hi : cuts[1] - 1;
        g.fillStyle = ctx.guideColors[i];
        g.fillRect(X(z) - 1, 0, 2, 164);
        g.fillRect(X(z) - 6, 0, 12, 8);
      });
    }
    function drawRings(v) {
      if (!ctx.ball || ctx.segPeek || !v.a || !v.transform) return;
      const {
        g,
        transform: { x, y, s }
      } = v;
      const a = ctx.ball.a || ctx.drag?.circle?.a;
      if (!a) return;
      g.save();
      g.strokeStyle = "#ffbe62";
      g.lineWidth = 1.5;
      g.setLineDash([5, 3]);
      for (const r of ctx.drag?.circle ? [
        ...ctx.ball.rings.filter((t) => t.z !== ctx.drag.circle.z),
        ctx.drag.circle
      ] : ctx.ball.rings) {
        if (v.a === a) {
          if (r.z !== ctx.P[a[2]]) continue;
          ctx.ringPath(g, r, x, y, s);
          g.stroke();
          if (!ctx.drag && r === ctx.ball.active) {
            const [hx, hy] = ctx.handleOf(r);
            g.fillStyle = "#ffbe62";
            g.fillRect(x(hx) - 5, y(hy) - 5, 10, 10);
          }
        } else {
          const d = v.a[2], c = d === a[0] ? r.x : r.y, span = r.r ** 2 - (ctx.P[d] + 0.5 - c) ** 2;
          if (span <= 0) continue;
          const q = [];
          q[a[2]] = r.z + 0.5;
          q[a[0]] = r.x;
          q[a[1]] = r.y;
          const along = v.a[0] === a[2] ? v.a[1] : v.a[0];
          const hits = [];
          if (r.points) {
            const axis = d === a[0] ? 0 : 1, z = ctx.P[d] + 0.5;
            let prev = r.points.at(-1);
            for (const cur of r.points) {
              if (prev[axis] < z !== cur[axis] < z) {
                const f = (z - prev[axis]) / (cur[axis] - prev[axis]);
                hits.push(prev[1 - axis] + f * (cur[1 - axis] - prev[1 - axis]));
              }
              prev = cur;
            }
            hits.sort((a2, b) => a2 - b);
          } else
            hits.push(q[along] - Math.sqrt(span), q[along] + Math.sqrt(span));
          g.beginPath();
          hits.forEach((n, i) => {
            q[along] = n;
            g[i % 2 ? "lineTo" : "moveTo"](x(q[v.a[0]]), y(q[v.a[1]]));
          });
          g.stroke();
        }
      }
      g.restore();
    }
    function drawBand(v) {
      const section = ctx.rawSection(v), limited = ctx.$("#paintHist").checked && !!ctx.displaySelection();
      const { bins, min, max, count } = limited ? ctx.selectionHistogram(v, section) : ctx.sliceStats(section);
      if (!ctx.bandGrip) {
        const a2 = Math.min(min, ctx.band[0]), b2 = Math.max(max, ctx.band[1]);
        ctx.bandDomain = a2 === b2 ? [a2 - 0.5, b2 + 0.5] : [a2, b2];
      }
      const [a, b] = ctx.bandDomain, x = (n) => 12 + 424 * (n - a) / (b - a);
      ctx.$("#densitySource").textContent = ctx.planeName(v) + " · " + ctx.axes[v.a[2]] + " " + section.at + (limited ? " · " + count + " selected" : "");
      ctx.$("#densityMin").textContent = +a.toPrecision(5);
      ctx.$("#densityMax").textContent = +b.toPrecision(5);
      ctx.$("#alphaRead").textContent = ctx.$("#rayOpacity").value + "%";
      const g = ctx.bandHist.getContext("2d"), peak = Math.sqrt(Math.max(1, ...bins));
      g.clearRect(0, 0, 448, 126);
      for (let n = 0; n < 256; n++) {
        const value = min + n * (max - min) / 255, h = 98 * Math.sqrt(bins[n]) / peak;
        g.fillStyle = value >= ctx.band[0] && value <= ctx.band[1] ? "#7de7dc" : "#52657a";
        g.fillRect(x(value), 108 - h, 2, h);
      }
      g.fillStyle = "#60dec827";
      g.fillRect(x(ctx.band[0]), 0, x(ctx.band[1]) - x(ctx.band[0]), 112);
      for (const value of ctx.band) {
        const p = x(value);
        g.fillStyle = "#8dffec";
        g.fillRect(p - 1, 0, 2, 115);
        g.beginPath();
        g.moveTo(p, 105);
        g.lineTo(p - 10, 124);
        g.lineTo(p + 10, 124);
        g.fill();
      }
    }
    function drawVolumeGuides() {
      const c = ctx.$("#rvGuide"), s = ctx.tomos[ctx.browsing]?.stack;
      ctx.guideEdges = [];
      c.hidden = !(ctx.viewMode === 3 && s && ctx.$("#rvSlab").open && ctx.reviewNow().slab && ctx.slabCamera?.s === s);
      if (c.hidden) return;
      const { u, down, m, dims, W, H } = ctx.slabCamera;
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");
      const project = (p) => [
        W / 2 + m * ctx.qdot(p, u),
        H / 2 + m * ctx.qdot(p, down)
      ];
      const dz = [u[2], down[2]].map((a) => a * m * dims[2] / s.shape[2]);
      for (const [i, z] of ctx.reviewNow().slab.cuts.entries()) {
        const pts = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1]
        ].map(
          ([x2, y2]) => project([
            x2 * dims[0] / 2,
            y2 * dims[1] / 2,
            (z / s.shape[2] - 0.5) * dims[2]
          ])
        );
        g.beginPath();
        pts.forEach((p, k) => {
          g.lineTo(...p);
          ctx.guideEdges.push({ a: p, b: pts[(k + 1) % 4], i, dz, z });
        });
        g.closePath();
        g.strokeStyle = "#05090a99";
        g.lineWidth = 4;
        g.stroke();
        g.strokeStyle = g.fillStyle = i ? "#80e1ff" : "#ffbb59";
        g.lineWidth = 1.8;
        g.stroke();
        const [x, y] = pts[i ? 0 : 2];
        g.fillRect(x - 5, y - 5, 10, 10);
      }
    }
    return {
      drawMeasure,
      drawPolygon,
      modelOverlay,
      projectMeasure,
      drawGuides,
      drawSlabs,
      drawRings,
      drawBand,
      drawVolumeGuides
    };
  }
  function createPlanes(ctx) {
    function planeHit(v, x, y) {
      let nearest = -Infinity, hit = null;
      for (const f of v.faces || []) {
        const { i, j, center, lo, hi, project } = f, [cx, cy] = project(center);
        const [[a, b], [c, d]] = [v.basis[i], v.basis[j]], det = a * d - b * c;
        if (Math.abs(det) < 1e-9) continue;
        const p = center.slice();
        p[i] += ((x - cx) * d - (y - cy) * c) / det;
        p[j] += ((y - cy) * a - (x - cx) * b) / det;
        const z = project(p)[2];
        if (z >= nearest && ctx.inBounds(p, [lo, hi])) {
          nearest = z;
          hit = {
            axis: f.k,
            point: p.map((n, i2) => ctx.clamp(Math.floor(n), lo[i2], hi[i2] - 1))
          };
        }
      }
      return hit;
    }
    function paintPlaneFallback(g, faces, basis, toward) {
      const parts = [];
      for (const { i, j, center, lo, hi, img, project } of faces) {
        for (const left of [0, 1])
          for (const lower of [0, 1]) {
            const x = left ? lo[i] : center[i], y = lower ? center[j] : hi[j];
            const w = (left ? center[i] : hi[i]) - x, h = y - (lower ? lo[j] : center[j]);
            const p = center.slice();
            p[i] = x;
            p[j] = y;
            const [tx, ty] = project(p), [a, b] = basis[i], [c, d] = basis[j];
            const order = Number((left ? -1 : 1) * toward[i] > 0) + Number((lower ? -1 : 1) * toward[j] > 0);
            parts.push({
              order,
              paint() {
                g.save();
                g.setTransform(a, b, -c, -d, tx, ty);
                g.drawImage(img, x, ctx.D[j] - y, w, h, 0, 0, w, h);
                g.restore();
              }
            });
          }
      }
      parts.sort((a, b) => a.order - b.order).forEach((part) => part.paint());
    }
    function pickPlane(v, x, y) {
      return planeHit(v, x, y)?.point || null;
    }
    function slidePlane(v, e) {
      const d = ctx.drag, k = d.axis, [a, b] = v.basis[k], length = Math.hypot(a, b);
      const x = e.offsetX - d.x, y = e.offsetY - d.y;
      if (!d.moved && Math.hypot(x, y) < 3) return;
      d.moved = true;
      const [lo, hi] = ctx.viewBox();
      const delta2 = length < 0.1 * v.fit ? -y / Math.max(0.2, v.fit) : (a * x + b * y) / (length * length);
      const n = ctx.clamp(Math.round(d.index + delta2), lo[k], hi[k] - 1);
      if (ctx.P[k] !== n) {
        ctx.P[k] = n;
        ctx.render();
      }
    }
    function packDensity(lo, hi, size) {
      const data = new Float32Array(size[0] * size[1] * size[2]), masked = ctx.usingMask();
      const coord = size.map(
        (n2, i) => Int32Array.from(
          { length: n2 },
          (_, j) => lo[i] + Math.floor((j + 0.5) * (hi[i] - lo[i]) / n2)
        )
      );
      const [sx, sy, sz] = ctx.volume.stride;
      let n = 0;
      for (const z of coord[2])
        for (const y of coord[1]) {
          const base = z * sz + y * sy;
          for (let i = 0; i < size[0]; i++) {
            const x = coord[0][i];
            data[n++] = masked && !ctx.maskAt(x, y, z) ? NaN : ctx.voxel(ctx.volume, base + x * sx);
          }
        }
      return data;
    }
    return { planeHit, paintPlaneFallback, pickPlane, slidePlane, packDensity };
  }
  function createHistory(ctx) {
    function latestUndo() {
      if (ctx.movePreview) return { type: "preview" };
      if (ctx.measuring && ctx.ruler?.waiting) return { type: "point" };
      if (ctx.pending)
        return { type: ctx.historyROI.length ? "draftEdit" : "draft" };
      let latest = { stamp: 0 };
      function consider(type, stamp, item) {
        if (stamp > latest.stamp) latest = { type, stamp, item };
      }
      consider("manager", ctx.managerUndo.at(-1)?.stamp);
      if (ctx.logbook?.pos > 0)
        consider("history", ctx.logbook.entries[ctx.logbook.pos].stamp);
      consider("spatial", ctx.paintUndo.at(-1)?.stamp);
      consider("measure", ctx.measureUndo.at(-1)?.stamp);
      consider("deleted", ctx.removed.at(-1)?.stamp);
      for (const m of ctx.items) {
        consider("create", m.created, m);
        consider("geometry", m.history.at(-1)?.stamp, m);
      }
      return latest;
    }
    function jump7(i) {
      const h = ctx.logbook, entry = h?.entries[i];
      if (!entry || ctx.drag || ctx.pending || ctx.draw || ctx.exporting || ctx.switching || i === h.pos)
        return;
      ctx.rewinding = true;
      const keep = ctx.painting, manual = ctx.segActive;
      try {
        h.pos = i;
        ctx.imageStack = entry.rows.map(snapshot7);
        const row = ctx.imageStack.find((r) => r.uid === entry.uid);
        ctx.drawStack();
        ctx.useImage(row, false);
        ctx.painting = keep && !!ctx.activeLayer;
        ctx.segActive = manual && ctx.painting;
        ctx.refreshHistory();
        ctx.render();
      } finally {
        ctx.rewinding = false;
      }
    }
    function snapshot7(row) {
      return {
        uid: row.uid,
        name: row.name,
        locked: row.locked,
        base: row.base,
        trace: row.trace,
        ancestors: row.ancestors,
        state: ctx.copyDisplay(row.state)
      };
    }
    function record7(title, row, group = "", detail = "") {
      if (!ctx.logbook || ctx.rewinding || !ctx.currentImage) return;
      const h = ctx.logbook, previous = h.entries[h.pos], now = Date.now();
      const combine = !!(group && previous?.group === group && previous.uid === row?.uid && previous.gesture === ctx.historyGesture && h.pos === h.entries.length - 1 && now - previous.time < 1200);
      if (combine && title.includes(" → "))
        title = previous.title.split(" → ")[0] + " → " + title.split(" → ").at(-1);
      if (row && !row.locked) {
        const prev = combine ? row.trace?.prev : row.trace;
        row.trace = {
          title: title + (detail ? " · " + detail : ""),
          prev,
          count: (prev?.count || 0) + 1
        };
      }
      const rows = ctx.imageStack.map((r) => {
        const old = previous?.rows.find((o) => o.uid === r.uid);
        return old && r !== row && old.name === r.name ? old : snapshot7(r);
      });
      const entry = {
        title,
        detail,
        time: now,
        rows,
        uid: ctx.currentImage.uid,
        name: ctx.currentImage.name,
        group,
        gesture: ctx.historyGesture,
        stamp: previous ? ++ctx.sequence : 0
      };
      appendRevision(h, entry, combine);
      if (h.pos > 0) ctx.$("#undo").disabled = false;
      ctx.refreshHistory();
      for (const el of ctx.$("#imageRows").children)
        if (el.querySelector("details")?.open)
          ctx.provenance(el.layer, el.querySelector(".traceBody"));
    }
    return { latestUndo, jump7, snapshot7, record7 };
  }
  exports.PreviewTasks = PreviewTasks;
  exports.ProjectState = ProjectState;
  exports.ToolManager = ToolManager;
  exports.Workspace = Workspace;
  exports.annotationId = annotationId;
  exports.appendRevision = appendRevision;
  exports.camera = camera;
  exports.checkpoint = checkpoint;
  exports.components = components;
  exports.createGallery = createGallery;
  exports.createHistory = createHistory;
  exports.createMeasurement = createMeasurement;
  exports.createModel = createModel;
  exports.createOverlays = createOverlays;
  exports.createPlanes = createPlanes;
  exports.createReview = createReview;
  exports.createRoi = createRoi;
  exports.createSegmentation = createSegmentation;
  exports.csvRecord = csvRecord;
  exports.direction = direction;
  exports.expandSlab = expandSlab;
  exports.historyDirection = historyDirection;
  exports.identify = identify;
  exports.loftTriangles = loftTriangles;
  exports.maskTiles = maskTiles;
  exports.matchRecord = matchRecord;
  exports.midpoint = midpoint;
  exports.migrateProject = migrateProject;
  exports.modeLabel = modeLabel;
  exports.motiveAngles = motiveAngles;
  exports.moveParticle = moveParticle;
  exports.nearestSurface = nearestSurface;
  exports.packSession = packSession;
  exports.parseTags = parseTags;
  exports.particleTables = particleTables;
  exports.physicalDistance = physicalDistance;
  exports.planes = planes;
  exports.refineMask = refineMask;
  exports.relAngles = relAngles;
  exports.relApply = relApply;
  exports.relFrame = relFrame;
  exports.relGrid = relGrid;
  exports.relMatch = relMatch;
  exports.relMatrix = relMatrix;
  exports.relParse = relParse;
  exports.relStem = relStem;
  exports.relWrite = relWrite;
  exports.rememberRedo = rememberRedo;
  exports.replayNext = replayNext;
  exports.resample = resample;
  exports.rescaleObjects = rescaleObjects;
  exports.sliceBasis = sliceBasis;
  exports.spherePlanes = spherePlanes;
  exports.stepModel = stepModel;
  exports.stepRating = stepRating;
  exports.toggleRating = toggleRating;
  exports.tracePath = tracePath;
  exports.unpackSession = unpackSession;
  exports.validateRecords = validateRecords;
  exports.volume = volume;
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
  return exports;
})({});

const shaders={"plane.frag":"#version 300 es\n precision highp float;\n in vec2 sampleUV;\n uniform sampler2D plane;\n out vec4 color;\n void main(){color=vec4(texture(plane,sampleUV).rgb,1.0);}","plane.vert":"#version 300 es\n layout(location=0) in vec3 screen;\n layout(location=1) in vec2 uv;\n out vec2 sampleUV;\n void main(){gl_Position=vec4(screen,1.0);sampleUV=uv;}","volume.frag":"#version 300 es\n precision highp float;\n uniform highp usampler3D density;\n uniform highp usampler3D labels;\n uniform vec3 palette[32];\n uniform int style;\n uniform bool gate,picking,negative;\n uniform float fade;\n uniform vec3 dx,dy,ray;\n uniform vec2 center,limits;\n uniform float opacity,polarity;\n out vec4 color;\n void main(){\n  vec2 offset=gl_FragCoord.xy-center;\n  vec3 o=vec3(.5)+dx*offset.x-dy*offset.y;\n  vec3 d=mix(ray,vec3(1e-10),lessThan(abs(ray),vec3(1e-10)));\n  vec3 a=-o/d,b=(1.-o)/d,nearV=min(a,b),farV=max(a,b);\n  float start=max(max(nearV.x,nearV.y),nearV.z);\n  float end=min(min(farV.x,farV.y),farV.z);\n  if(end<=start)discard;\n  vec3 speed=abs(ray)*vec3(textureSize(density,0));\n  float steps=ceil((end-start)*max(speed.x,max(speed.y,speed.z)));\n  vec3 stepV=ray*((end-start)/steps);\n  vec3 first=o+start*ray+.5*stepV;\n  vec4 acc=vec4(0.);\n  for(int i=0;i<514;i++){\n   if(float(i)>=steps)break;\n   // Keep invalid and masked samples exact across GPU NaN optimizations.\n   highp uint bits=texture(density,first+float(i)*stepV).r;\n   if((bits & 0x7f800000u)==0x7f800000u)continue;\n   float value=uintBitsToFloat(bits);\n   vec3 pos=first+float(i)*stepV;\n   int id=style==0?0:int(texture(labels,pos).r);\n   if((style==2&&id==0)||(style==3&&id!=0))continue;\n   if((id==0||gate)&&(value<limits.x||value>limits.y))continue;\n   if(style==1&&id==0&&fade==0.)continue;\n   if(picking){\n    highp ivec3 dims=textureSize(density,0);\n    highp ivec3 ijk=clamp(ivec3(pos*vec3(dims)),ivec3(0),dims-1);\n    highp int n=ijk.x+dims.x*(ijk.y+dims.y*ijk.z);\n    color=vec4(n&255,(n>>8)&255,(n>>16)&255,128+(n>>24))/255.;\n    return;\n   }\n   float t=limits.x==limits.y?.5:(value-limits.x)/(limits.y-limits.x);\n   float weight=polarity==0.?1.:mix(.08,1.,polarity>0.?t:1.-t);\n   float alpha=opacity*weight*(1.-acc.a);\n   vec3 tint=vec3(.84,.94,1.);\n   if(id!=0){\n    tint=palette[id-1];\n    alpha=min(1.,opacity*3.)*(gate?weight:1.)*(1.-acc.a);\n   }else if(style==1)alpha*=fade;\n   float shade=1.-.62*(float(i)/steps);\n   vec3 rgb=tint*shade;\n   if(negative&&id==0)rgb=vec3(1.)-rgb;\n   acc+=vec4(rgb,1.)*alpha;\n   if(acc.a>.995)break;\n  }\n  color=negative&&!picking?vec4(acc.rgb+vec3(1.-acc.a),1.):acc;\n }","volume.vert":"#version 300 es\n void main(){\n  vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);\n  gl_Position=vec4(v,0.,1.);\n }"};

const appState=new Runtime.Workspace(window,navigator.deviceMemory)
const bindings={
get $(){return $},
get D(){return D},
get P(){return P},set P(value){P=value},
get R(){return R},set R(value){R=value},
get activeLayer(){return activeLayer},
get analysisBounds(){return analysisBounds},
get anchor(){return anchor},set anchor(value){anchor=value},
get appState(){return appState},
get appendInstance(){return appendInstance},
get axes(){return axes},
get ball(){return ball},
get band(){return band},
get bandDomain(){return bandDomain},set bandDomain(value){bandDomain=value},
get bandGrip(){return bandGrip},
get bandHist(){return bandHist},
get binEdited(){return binEdited},
get binInfo(){return binInfo},
get browsing(){return browsing},
get buildProjection(){return buildProjection},
get buildStack(){return buildStack},
get changedModel(){return changedModel},
get chosenViews(){return chosenViews},
get clamp(){return clamp},
get clipCrop(){return clipCrop},
get copy(){return copy},
get copyDisplay(){return copyDisplay},
get crop(){return crop},set crop(value){crop=value},
get current(){return current},set current(value){current=value},
get currentImage(){return currentImage},
get currentScale(){return currentScale},
get inspectInput(){return inspectInput},
get compactCover(){return compactCover},
get currentTomo(){return currentTomo},
get cutDrag(){return cutDrag},set cutDrag(value){cutDrag=value},
get demoObject(){return demoObject},
get fitDensityProfile(){return fitDensityProfile},
get densityProfile(){return densityProfile},
get depthPoint(){return depthPoint},
get displaySelection(){return displaySelection},
get draftBounds(){return draftBounds},set draftBounds(value){draftBounds=value},
get drag(){return drag},set drag(value){drag=value},
get draw(){return draw},set draw(value){draw=value},
get drawReviewSlab(){return drawReviewSlab},
get drawStack(){return drawStack},
get drawStartRow(){return drawStartRow},
get drawingModel(){return drawingModel},
get editCut(){return editCut},
get editReview(){return editReview},set editReview(value){editReview=value},
get enabled(){return enabled},set enabled(value){enabled=value},
get exitPicking(){return exitPicking},
get exporting(){return exporting},
get face(){return face},
get folder(){return folder},set folder(value){folder=value},
get full(){return full},
get galleryTitle(){return galleryTitle},
get geometry(){return geometry},
get gridXY(){return gridXY},
get guideColors(){return guideColors},
get guideEdges(){return guideEdges},set guideEdges(value){guideEdges=value},
get handleOf(){return handleOf},
get highlightFor(){return highlightFor},
get historyGesture(){return historyGesture},
get historyROI(){return historyROI},set historyROI(value){historyROI=value},
get imageStack(){return imageStack},set imageStack(value){imageStack=value},
get imageView(){return imageView},
get inBounds(){return inBounds},
get inCrop(){return inCrop},
get instance(){return instance},
get items(){return items},
get lastPanel(){return lastPanel},set lastPanel(value){lastPanel=value},
get lengths(){return lengths},
get listItems(){return listItems},
get listSelectionActive(){return listSelectionActive},set listSelectionActive(value){listSelectionActive=value},
get listSignature(){return listSignature},set listSignature(value){listSignature=value},
get local(){return local},
get lockedReview(){return lockedReview},
get logbook(){return logbook},
get managerUndo(){return managerUndo},
get marginPercent(){return marginPercent},
get maskAt(){return maskAt},
get mdocStem(){return mdocStem},
get mdocs(){return mdocs},
get measureText(){return measureText},
get measureUndo(){return measureUndo},
get measures(){return measures},
get measuring(){return measuring},set measuring(value){measuring=value},
get metric(){return metric},
get modAnchor(){return modAnchor},set modAnchor(value){modAnchor=value},
get modChoose(){return modChoose},
get modHistory(){return modHistory},
get modId(){return modId},
get drawAnnotation(){return drawAnnotation},
get modOn(){return modOn},
get modProject(){return modProject},
get modSelection(){return modSelection},set modSelection(value){modSelection=value},
get modSource(){return modSource},
get modVertex(){return modVertex},
get movePreview(){return movePreview},
get obj(){return obj},
get objects(){return objects},set objects(value){objects=value},
get oblique(){return oblique},
get overlapsSlab(){return overlapsSlab},
get paintChange(){return paintChange},
get paintRevision(){return paintRevision},set paintRevision(value){paintRevision=value},
get paintUndo(){return paintUndo},
get painting(){return painting},set painting(value){painting=value},
get pending(){return pending},set pending(value){pending=value},
get picked(){return picked},set picked(value){picked=value},
get planeHit(){return planeHit},
get planeName(){return planeName},
get pngBlob(){return pngBlob},
get polygonDraft(){return polygonDraft},
get pretty(){return pretty},
get profile(){return profile},
get promote(){return promote},
get provenance(){return provenance},
get qdot(){return qdot},
get rawSection(){return rawSection},
get readMRC(){return readMRC},
get refreshHistory(){return refreshHistory},
get refreshStart(){return refreshStart},
get removed(){return removed},
get render(){return render},
get resetZoom(){return resetZoom},
get revealInstance(){return revealInstance},
get reviewNow(){return reviewNow},
get reviewProfile(){return reviewProfile},
get reviewZoom(){return reviewZoom},
get rewinding(){return rewinding},set rewinding(value){rewinding=value},
get ringPath(){return ringPath},
get roiFolder(){return roiFolder},set roiFolder(value){roiFolder=value},
get roiName(){return roiName},
get ruler(){return ruler},set ruler(value){ruler=value},
get rvFrame(){return rvFrame},
get rvRound(){return rvRound},
get samePlane(){return samePlane},
get segActive(){return segActive},set segActive(value){segActive=value},
get segAnchor(){return segAnchor},
get segBusy(){return segBusy},set segBusy(value){segBusy=value},
get segMsg(){return segMsg},
get segPeek(){return segPeek},
get segPreview(){return segPreview},set segPreview(value){segPreview=value},
get selectSlab(){return selectSlab},
get selectionHistogram(){return selectionHistogram},
get sequence(){return sequence},set sequence(value){sequence=value},
get showTool(){return showTool},
get slabCamera(){return slabCamera},
get slabIndex(){return slabIndex},
get sliceCorners(){return sliceCorners},
get sliceExtents(){return sliceExtents},
get sliceStats(){return sliceStats},
get slicerMode(){return slicerMode},
get source(){return source},
get startDraft(){return startDraft},
get startSpacing(){return startSpacing},
get switching(){return switching},
get syncGallerySelection(){return syncGallerySelection},
get syncReviewLock(){return syncReviewLock},
get toParent(){return toParent},
get toggle(){return toggle},
get tomos(){return tomos},
get touchProject(){return touchProject},
get useImage(){return useImage},
get usingMask(){return usingMask},
get validBounds(){return validBounds},
get viewBox(){return viewBox},
get viewMode(){return viewMode},
get viewPlanes(){return viewPlanes},
get viewXY(){return viewXY},
get views(){return views},
get visible(){return visible},
get visibleGeometry(){return visibleGeometry},
get volume(){return volume},
get volumeOptions(){return volumeOptions},
get voxel(){return voxel},
get warmAbort(){return warmAbort},set warmAbort(value){warmAbort=value},
get warming(){return warming},set warming(value){warming=value},
get zRange(){return zRange}
}
