let streamLevel;
// Keep particles in the original grid. A virtual view is a reslice, never a new RELION input.
(() => {
  const box = document.createElement("dialog");
  box.id = "lamella";
  box.setAttribute("aria-label", "Lamella Leveling");
  box.innerHTML = `
<div class="lvTop"><strong>Lamella Leveling</strong><span id="lvName"></span><b id="lvState"></b><button id="lvClose">Close</button></div>
<div id="lvPlanes"><figure><canvas></canvas><figcaption></figcaption></figure><figure><canvas></canvas><figcaption></figcaption></figure><figure><canvas></canvas><figcaption></figcaption></figure></div>
<div id="lvTools">
<output role="status" id="lvStatus"></output><b>01 · Orientation</b>
<div class="lvPair"><button id="lvAuto">Auto Level</button><button id="lvLines">Draw slopes</button></div>
<div id="lvAngles"></div>
<label><input type="checkbox" id="lvFit">Fit Z to estimated band</label>
<div class="lvPair"><label>Lower<input type="number" step="any" id="lvLow"></label><label>Upper<input type="number" step="any" id="lvHigh"></label></div>
<label>Margin per side (%)<input id="lvMargin" type="number" min="0" max="100" value="15"></label>
<p id="lvConfidence"></p><output id="lvInfo"></output>
<div class="lvPair"><button id="lvReset">Reset</button><button id="lvApply" class="on">Apply to View</button></div>
<hr><b>02 · Virtual view</b>
<div class="lvPair"><select id="lvZoom" aria-label="Zoom around cursor"><option value="1">Fit · 1×</option><option value="2">Zoom · 2×</option><option value="4">Zoom · 4×</option><option value="8">Zoom · 8×</option></select><button id="lvGuides" class="on">Guides</button></div>
<label>Contrast<input type="range" min="0.4" max="3" step=".05" value="1" id="lvContrast"></label>
<select id="lvMode" aria-label="Picking mode"><option value="0">Navigate</option><option value="1">Particle · center</option><option value="2">Particle · tail → head</option><option value="3">Particle · tail → head → side</option></select>
<p id="lvHint"></p><button id="lvUndo">Undo last point</button>
<hr><b>03 · Derived volume</b>
<button id="lvGenerate">Generate Leveled Tomogram</button>
<p id="lvFiles"></p></div>`;
  document.body.append(box);
  const q = (id) => box.querySelector("#lv" + id),
    axes = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 2, 0],
    ],
    canvases = [...box.querySelectorAll("canvas")];
  const message = (s) => (q("Status").textContent = s);
  const transform = (m, p) =>
    m.slice(0, 3).map((r) => r[3] + p.reduce((s, x, i) => s + r[i] * x, 0));
  let t,
    dims,
    spacing,
    version,
    g,
    seq = 0,
    timer,
    ready,
    applied,
    writing = false,
    lines,
    points,
    dragLine,
    undo,
    session;
  const slopes = ["XZ", "YZ"].map((label, i) => {
    const el = document.createElement("label");
    el.innerHTML =
      label +
      '° <input type="range" min="-75" max="75" step=".01"><input type="number" min="-75" max="75" step=".01" aria-label="' +
      label +
      ' slope">';
    q("Angles").append(el);
    const [slider, number] = el.children;
    slider.oninput = () => {
      number.value = slider.value;
      edit(true);
    };
    number.oninput = () => {
      slider.value = number.value;
      edit(true);
    };
    return number;
  });
  function putAngles(a) {
    slopes.forEach((el, i) => {
      el.value = +a[i].toFixed(6);
      el.previousElementSibling.value = el.value;
    });
  }
  function settings() {
    const angles = slopes.map((s) => s.valueAsNumber),
      margin = q("Margin").valueAsNumber;
    const band = q("Fit").checked
      ? [q("Low").valueAsNumber, q("High").valueAsNumber]
      : null;
    if (
      !angles.every((n) => Math.abs(n) <= 75) ||
      !(margin >= 0 && margin <= 100) ||
      (band && !(band[0] < band[1]))
    )
      throw Error("Check slopes, margin and Z limits.");
    return { angles, margin, band };
  }
  function load(s) {
    putAngles(s?.angles || [0, 0]);
    q("Fit").checked = !!s?.band;
    q("Margin").value = s?.margin ?? 15;
    q("Low").value = s?.band?.[0] ?? -Math.floor((dims[2] - 1) / 2);
    q("High").value = s?.band?.[1] ?? Math.floor((dims[2] - 1) / 2);
    q("Confidence").textContent =
      "Limits are signed voxels from the rotated center. Full XY coverage.";
  }
  function sync() {
    q("State").textContent = lines
      ? "Draw slopes"
      : applied
        ? "Virtual · original coordinates"
        : "Preview";
    q("Zoom").disabled = !ready || writing || !!lines;
    q("Apply").disabled = !ready || lines || writing;
    q("Mode").disabled = !ready || !applied || writing;
    q("Generate").disabled = q("Mode").disabled;
    q("Undo").disabled = writing || !(points.length || undo.length);
    q("Hint").textContent = lines
      ? "Drag along the lamella in XZ and YZ. Click Finish to preview."
      : !applied
        ? "Scroll to slice. Click to recenter. Apply before picking."
        : (+q("Mode").value
            ? "Click to pick " +
              (["center", "tail", "tail"][+q("Mode").value - 1] || "") +
              ". "
            : "Click to recenter. ") +
          "Scroll to slice · Shift-click to navigate. " +
          (points.length === 1
            ? "Next: head."
            : points.length === 2
              ? "Next: side."
              : "");
    q("Lines").textContent = lines ? "Finish" : "Draw slopes";
    q("Files").textContent = (t.leveling?.files || [])
      .map((f) => f.path)
      .join("\n");
  }
  function call(action, opts = {}) {
    return postLocal(
      "/level",
      JSON.stringify({
        index: t.index,
        dims,
        spacing,
        version,
        action,
        ...opts,
      }),
    ).then(JSON.parse);
  }
  const models = () =>
    t === currentTomo
      ? modSource === volume
        ? objects
        : []
      : t.state?.model?.objects || t.annotationObjects || [];
  function paint() {
    if (!g) return;
    canvases.forEach((canvas, a) => {
      const [i, j, k] = axes[a],
        [w, h, raw] = g.frames[a],
        ctx = canvas.getContext("2d");
      canvas.width = w;
      canvas.height = h;
      const rect = canvas.parentNode.getBoundingClientRect(),
        scale = Math.min(
          (rect.width - 4) / g.shape[i],
          (rect.height - 4) / g.shape[j],
        );
      canvas.style.width = g.shape[i] * scale + "px";
      canvas.style.height = g.shape[j] * scale + "px";
      const im = ctx.createImageData(w, h),
        data = atob(raw),
        c = +q("Contrast").value;
      for (let n = 0; n < data.length; n++) {
        const v = 128 + (data.charCodeAt(n) - 128) * c;
        im.data[4 * n] = im.data[4 * n + 1] = im.data[4 * n + 2] = v;
        im.data[4 * n + 3] = 255;
      }
      ctx.putImageData(im, 0, 0);
      canvas.nextElementSibling.textContent =
        ["XY · Z ", "XZ · Y ", "YZ · X "][a] +
        +g.pos[k].toFixed(1) +
        " / " +
        (g.shape[k] - 1);
      const xy = (p) => [
        0.5 + ((p[i] - g.starts[i]) * (w - 1)) / g.spans[i],
        0.5 + (1 - (p[j] - g.starts[j]) / g.spans[j]) * (h - 1),
      ];
      function stroke(u, v, color) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(...u);
        ctx.lineTo(...v);
        ctx.stroke();
      }
      if (q("Guides").classList.contains("on")) {
        const [x, y] = xy(g.pos);
        stroke([0, y], [w, y], "#68e5f073");
        stroke([x, 0], [x, h], "#68e5f073");
      }
      const mark = (p, color) => {
        const u = transform(g.forward, p);
        if (Math.abs(u[k] - g.pos[k]) > 1.5) return;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.arc(...xy(u), 4, 0, Math.PI * 2);
        ctx.stroke();
      };
      ctx.lineWidth = 1.5;
      for (const o of models())
        if (!o.type && o.shown)
          o.items.forEach(([p], n) => {
            mark(p, o.color);
            const r = o.records?.[n];
            if (r?.tail && Math.abs(transform(g.forward, p)[k] - g.pos[k]) <= 2)
              stroke(
                xy(transform(g.forward, r.tail)),
                xy(transform(g.forward, r.head)),
                o.color,
              );
          });
      points.forEach((p) => mark(p, "#ffbf66"));
      if (lines && a && lines[a]) stroke(...lines[a].map(xy), "#ffbf66");
    });
  }
  new ResizeObserver(() => {
    if (box.open) paint();
  }).observe(q("Planes"));
  function refresh(pos = null, auto = false, delay = 0) {
    const id = ++seq;
    clearTimeout(timer);
    ready = false;
    sync();
    message(auto ? "Estimating local profiles…" : "Reslicing…");
    timer = setTimeout(async () => {
      try {
        if (auto) {
          const result = await monitorRun("Auto level · "+t.name,()=>call("auto"));
          if (id !== seq) return;
          version = result.version;
          load({ ...result, margin: +q("Margin").value });
          q("Confidence").textContent =
            result.confidence +
            " confidence · " +
            result.tiles +
            "/64 tiles. Inspect both planes. Limits relative to center.";
        }
        const result = await call("preview", {
          ...settings(),
          pos,
          zoom: +q("Zoom").value,
        });
        if (id !== seq) return;
        g = result;
        version = g.version;
        ready = true;
        q("Info").textContent =
          dims.join(" × ") +
          " → " +
          g.shape.join(" × ") +
          "\nFloat32 · " +
          (g.shape.reduce((n, d) => n * d, 4) / 1048576).toFixed(1) +
          " MiB";
        paint();
        message("");
      } catch (e) {
        if (id === seq) message(e.message);
      }
      if (id === seq) sync();
    }, delay);
  }
  function edit(manual) {
    if (writing) return;
    lines = null;
    points = [];
    applied = false;
    q("Mode").value = "0";
    if (manual)
      q("Confidence").textContent =
        "Manual · Check Z limits relative to center.";
    refresh(null, false, 150);
  }
  for (const id of ["Margin", "Low", "High", "Fit"])
    q(id).oninput = () => {
      if (id === "Low" || id === "High") q("Fit").checked = true;
      edit(false);
    };
  q("Auto").onclick = () => {
    lines = null;
    points = [];
    applied = false;
    q("Mode").value = "0";
    q("Zoom").value = 1;
    refresh(null, true);
  };
  q("Lines").onclick = () => {
    if (lines) {
      const angles = slopes.map((s, i) => {
        const pair = lines[i + 1];
        if (!pair) return 0;
        const [a, b] = pair;
        return (Math.atan((b[2] - a[2]) / (b[i] - a[i])) * 180) / Math.PI;
      });
      if (!angles.every((a) => Math.abs(a) <= 75))
        return message("Draw a shallower line.");
      putAngles(angles);
      edit(true);
    } else {
      q("Zoom").value = 1;
      load(null);
      edit(true);
      lines = {};
      sync();
    }
  };
  q("Reset").onclick = () => {
    q("Zoom").value = 1;
    load(null);
    edit(false);
  };
  q("Zoom").onchange = () => refresh(g?.pos);
  q("Guides").onclick = () => {
    q("Guides").classList.toggle("on");
    paint();
  };
  q("Contrast").oninput = paint;
  q("Mode").onchange = () => {
    points = [];
    paint();
    sync();
  };
  function remember() {
    t.leveling = {
      ...settings(),
      pos: g.pos,
      zoom: +q("Zoom").value,
      files: t.leveling?.files || [],
      forward: g.forward,
      inverse: g.inverse,
      shape: g.shape,
    };
    touchProject();
  }
  q("Apply").onclick = () => {
    remember();
    applied = true;
    sync();
    message("Virtual view saved to session. Save Project to retain it.");
  };
  q("Generate").onclick = async () => {
    const owner=t,dir=directoryKey, files=t.leveling.files
    const payload=JSON.stringify({index:t.index,dims,spacing,version,action:"generate",...settings(),
      relGrid:t.relGrid||null,tomoName:t.relGrid?.name||Runtime.relStem(t.originalName||t.name)})
    const task=deskTask("Level · "+t.name)
    message("Queued · Work can continue. Keep the session open.")
    levelTail=levelTail.then(async()=>{
      task.state="Generating"
      try{
        const result=JSON.parse(await postLocal("/level",payload,dir))
        if(directoryKey===dir && listedGrid(owner)){
          files.push(result)
          const row=tomos.find(x=>sourceGrid(x)===owner)
          if(row){const tile=gridXY.children[tomos.indexOf(row)];if(tile?.entry===row)versionPicker(tile,row)}
          if(switching)appState.project.touch();else touchProject()
          if(t===owner&&box.open){sync();message("Saved transform: "+result.transform)}
        }
        task.finish("Saved · "+result.path)
        if(directoryKey===dir&&listedGrid(owner))$('#batchNote').textContent='Leveled ready · '+owner.name+' · Save project'
      }catch(e){task.finish(e.message,true);if(t===owner&&box.open)message(e.message)}
    })
  }
  let levelTail=Promise.resolve()
  function pick(p) {
    const n = +q("Mode").value;
    let original = transform(g.inverse, p);
    if (original.some((x, i) => x < -0.000001 || x > dims[i] - 1 + 0.000001))
      throw Error("Outside original volume.");
    original = original.map((x, i) => clamp(x, 0, dims[i] - 1));
    const [tail, head, side] = [...points, original];
    if (head) Runtime.direction(tail, head);
    if (side) Runtime.relFrame({ tail, head, side }, spacing);
    if (points.length + 1 < n) {
      points.push(original);
      return;
    }
    const active = t === currentTomo;
    if (active && modSource !== volume) {
      modSource = volume;
      objects = demoModels();
      obj = objects[0];
      instance = -1;
      modHistory = [];
      singleInstance();
    }
    const target = active
      ? objects
      : t.state?.model?.objects || (t.annotationObjects ??= []);
    if (active) modRemember();
    let o = target.find((item) => item.uid === session[n] && !item.locked);
    if (!o) {
      o = Runtime.identify(
        demoObject(
          ["", "Leveled centers", "Leveled axes", "Leveled frames"][n],
          0,
          typeColors[0],
          10,
        ),
      );
      o.paired = n > 1;
      o.full = n === 3;
      target.push(o);
      session[n] = o.uid;
    }
    const i = appendInstance(o);
    o.items[i].push(head ? Runtime.midpoint(tail, head) : tail);
    const r = Runtime.identify(o).records[i];
    if (head) Object.assign(r, { tail, head, side: side || null });
    undo.push({ o, i });
    points = [];
    touchProject();
    if (active) modChoose(o, i, false);
    message("Stored in original Model · " + o.names[i]);
  }
  q("Undo").onclick = () => {
    if (points.length) points.pop();
    else if (undo.length) {
      const { o, i } = undo.pop();
      if (t === currentTomo) modRemember();
      o.items.splice(i, 1);
      o.names.splice(i, 1);
      o.records.splice(i, 1);
      if (t === currentTomo) modChoose(o, -1, false);
      touchProject();
    }
    sync();
    paint();
  };
  canvases.forEach((canvas, a) => {
    const [i, j, k] = axes[a];
    const at = (e) => {
      const r = canvas.getBoundingClientRect(),
        p = g.pos.slice();
      for (const [d, f, n] of [
        [i, (e.clientX - r.left) / r.width, canvas.width],
        [j, 1 - (e.clientY - r.top) / r.height, canvas.height],
      ])
        p[d] = g.starts[d] + clamp((f * n - 0.5) / (n - 1), 0, 1) * g.spans[d];
      return p;
    };
    canvas.onpointerdown = (e) => {
      if (!ready || writing || e.button) return;
      const p = at(e);
      if (lines) {
        if (a) {
          dragLine = a;
          lines[a] = [p, p];
          canvas.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (applied && +q("Mode").value && !e.shiftKey) {
        try {
          pick(p);
        } catch (err) {
          message(err.message);
        }
        paint();
        sync();
      } else refresh(p);
    };
    canvas.onpointermove = (e) => {
      if (lines && dragLine === a) {
        lines[a][1] = at(e);
        paint();
      }
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      dragLine = null;
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      if (!g || !ready || writing || lines) return;
      const p = g.pos.slice();
      p[k] = clamp(
        p[k] + Math.sign(e.deltaY) * (e.shiftKey ? 5 : 1),
        0,
        g.shape[k] - 1,
      );
      refresh(p);
    };
  });
  function open(tomo) {
    t = tomo;
    version = null;
    g = null;
    ready = false;
    points = [];
    undo = [];
    lines = null;
    session = {};
    applied = !!t?.leveling;
    q("Mode").value = "0";
    q("Contrast").value = 1;
    q("Zoom").value = t?.leveling?.zoom || 1;
    q("Info").textContent = "";
    q("Files").textContent = "";
    q("Name").textContent = t?.name || "No input";
    box.showModal();
    dims = t === currentTomo && volume ? D : t?.cover?.shape || t?.stack?.shape;
    spacing = t && startSpacing(t);
    q("Tools").scrollTop = 0;
    const reason = t?.variant ? "Select Original on the Gallery card to create another leveled version." : resampledGrid(t)
      ? "This volume was resampled. Open the original grid to level it."
      : !local || t?.index == null || chosen
        ? "Open the original MRC and project folder through the TomoSpace launcher."
        : !dims || !spacing
          ? "Missing dimensions or voxel size. Check the MRC header in Start."
          : "";
    if (reason) {
      q("State").textContent = "Unavailable";
      q("Hint").textContent = q("Confidence").textContent = "";
      message(reason);
      q("Tools")
        .querySelectorAll("button,input,select")
        .forEach((el) => (el.disabled = true));
      return;
    }
    q("Tools")
      .querySelectorAll("button,input,select")
      .forEach((el) => (el.disabled = false));
    load(t.leveling);
    refresh(t.leveling?.pos);
  }
  q("Close").onclick = () => box.close();
  box.oncancel = (e) => {
    if (writing) e.preventDefault();
  };
  box.onkeydown = (e) => {
    e.stopPropagation();
    if (e.ctrlKey && e.code === "KeyT") {
      e.preventDefault();
      q("Guides").click();
    }
  };
  box.onclose = () => {
    seq++;
    clearTimeout(timer);
    if (applied && ready && g) {
      t.leveling.pos = g.pos;
      t.leveling.zoom = +q("Zoom").value;
      touchProject();
    }
    g = null;
    canvases.forEach((c) => (c.width = 1));
  };
  streamLevel=open;
  $("#levelNav").onclick = () => open(currentTomo);
  $("#levelView").onclick = () => open(tomos[browsing]);
})();
