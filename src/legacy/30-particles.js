// Both projections address the same model point arrays, including across classes.
(() => {
  const dlg = deskDialog(
    "particles81",
    "View particles",
    '<div class="deskPanes"><section><div class="line"></div><canvas></canvas></section><section><div class="line">3D overview · <b style="color:#ff696e">X</b><b style="color:#65e7ac">Y</b><b style="color:#65a4ff">Z</b> · Center-only picks have no arrows</div><canvas></canvas></section></div><output></output><p>Click to select · Ctrl / Shift adds · Drag to box-select · Right drag to rotate · Middle drag to pan · Wheel to zoom · Ctrl + ← / → switches view · Delete removes selected picks · Ctrl+Z undoes</p>',
  );
  const tools = dlg.firstChild.children[1],
    note = dlg.querySelector("output");
  const leftMode = deskSelect(["XY", "XZ", "YZ", "3D"], 3);
  leftMode.id = "particlePlane";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = 0;
  const caption = document.createElement("b");
  dlg.querySelector(".line").append(leftMode, slider, caption);
  const panels = [...dlg.querySelectorAll("canvas")].map((c, i) => ({
    c,
    i,
    g: c.getContext("2d"),
    points: [],
    pan: [0, 0],
    factor: 1,
    s: document.createElement("span"),
  }));
  let dragInfo = null,
    stamps = [],
    repaint = 0,
    selection = new Set();
  function rows() {
    return objects.flatMap((o) =>
      !o.type && o.shown
        ? o.items.flatMap((a, i) =>
            a[0] && inCrop(a[0])
              ? [{ o, i, a, p: a[0], r: o.records?.[i] }]
              : [],
          )
        : [],
    );
  }
  function update() {
    if (!repaint)
      repaint = requestAnimationFrame(() => {
        repaint = 0;
        if (dlg.open) paint();
      });
  }
  function arrow(g, x, y, dx, dy, color) {
    g.strokeStyle = g.fillStyle = color;
    const theta = Math.atan2(dy, dx),
      u = x + dx,
      v = y + dy;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
    if (Math.hypot(dx, dy) < 2) return;
    g.beginPath();
    g.moveTo(u, v);
    for (const t of [-0.52, 0.52])
      g.lineTo(u - 4 * Math.cos(theta + t), v - 4 * Math.sin(theta + t));
    g.fill();
  }
  function paint() {
    const data = rows(),
      mode = leftMode.selectedIndex,
      plane = viewPlanes[mode];
    const spacing = metric(),
      units = spacing.every((s) => s > 0)
        ? spacing.map((s) => s / spacing[0])
        : [1, 1, 1];
    const [lo, hi] = viewBox();
    slider.hidden = !plane;
    caption.textContent = plane
      ? "XYZ"[plane[2]] + " " + P[plane[2]]
      : "Density";
    if (plane) {
      slider.min = lo[plane[2]];
      slider.max = hi[plane[2]] - 1;
      slider.value = P[plane[2]];
    }
    for (const panel of panels) {
      const { g, c, pan, factor } = panel,
        w = (c.width = Math.max(10, c.clientWidth)),
        h = (c.height = Math.max(10, c.clientHeight));
      g.fillStyle = "#070e17";
      g.fillRect(0, 0, w, h);
      const flat = !panel.i && plane;
      let project;
      if (flat) {
        const [i, j, k] = plane,
          W = D[i],
          H = D[j],
          m = Math.min(w / (W * units[i]), h / (H * units[j])) * factor;
        const fx = m * units[i],
          fy = m * units[j],
          x = w / 2 + pan[0] - (W * fx) / 2,
          y = h / 2 + pan[1] - (H * fy) / 2;
        project = (p) => [
          x + (p[i] + 0.5) * fx,
          y + (H - p[j] - 0.5) * fy,
          p[k] - P[k],
        ];
        const key = [mode, P[k]].join();
        if (panel.sliceKey !== key) {
          panel.sliceKey = key;
          const img = (panel.slice = document.createElement("canvas")),
            step = Math.max(1, Math.max(W, H) / 1536),
            iw = Math.ceil(W / step),
            ih = Math.ceil(H / step);
          grayCanvas(
            img,
            iw,
            ih,
            (u, v) =>
              127.5 +
              (255 *
                (voxel(
                  volume,
                  Math.floor((u * W) / iw) * volume.stride[i] +
                    Math.floor((v * H) / ih) * volume.stride[j] +
                    P[k] * volume.stride[k],
                ) -
                  volume.center)) /
                volume.width,
          );
        }
        g.drawImage(panel.slice, x, y, W * fx, H * fy);
      } else {
        panel.zoom = null;
        Runtime.camera(panel, w, h, lo, hi, units, angle, elevation);
        panel.zoom = panel.fit * factor;
        const cam = Runtime.camera(
          panel,
          w,
          h,
          lo,
          hi,
          units,
          angle,
          elevation,
        );
        project = (p) => cam.proj(p.map((n) => n + 0.5));
        if (!panel.i) {
          g.save();
          scene(panel, w, h);
          g.restore();
        } else {
          g.strokeStyle = "#30435a";
          for (let n = 0; n < 8; n++)
            for (let i = 0; i < 3; i++)
              if (!(n & (1 << i))) {
                const p = lo.map((x, k) => (n & (1 << k) ? hi[k] : x)),
                  q = p.slice();
                q[i] = hi[i];
                g.beginPath();
                g.moveTo(...cam.proj(p));
                g.lineTo(...cam.proj(q));
                g.stroke();
              }
        }
      }
      panel.points = [];
      for (const row of data) {
        const { a, p, r, o } = row,
          [x, y, z] = project(p),
          active = selection.has(a);
        if (flat && Math.abs(z) > Math.max(1, o.size || 1) && !active) continue;
        if (x < 0 || x > w || y < 0 || y > h) continue;
        panel.points.push({ ...row, x, y, z });
        g.lineWidth = active ? 2 : 1.25;
        if (panel.i && r?.tail) {
          try {
            const frame = Runtime.relFrame(r, [1, 1, 1]);
            frame.forEach((v, i) => {
              const [u, b] = project(p.map((n, k) => n + v[k] / units[k]));
              const m = (active ? 32 : 19) / panel.zoom;
              arrow(
                g,
                x,
                y,
                (u - x) * m,
                (b - y) * m,
                ["#ff606a", "#43dba0", "#639aff"][i],
              );
            });
          } catch {}
        }
        g.beginPath();
        g.arc(x, y, active ? 6 : 3, 0, Math.PI * 2);
        g.fillStyle = active ? "#ffda60" : o.color || "#d4edff";
        g.fill();
        g.strokeStyle = "#071624";
        g.stroke();
      }
      for (const pt of panel.points)
        if (selection.has(pt.a)) {
          g.beginPath();
          g.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
          g.strokeStyle = "#ffe174";
          g.lineWidth = 2;
          g.stroke();
        }
      if (dragInfo?.panel === panel && dragInfo.button === 0) {
        const { x, y, u, v } = dragInfo;
        g.strokeStyle = "#64ffdf";
        g.fillStyle = "#3cdbc52a";
        g.fillRect(x, y, u - x, v - y);
        g.strokeRect(x, y, u - x, v - y);
      }
    }
    note.textContent =
      data.length +
      " visible particles · " +
      selection.size +
      " selected" +
      (data.some((x) => x.o.locked && selection.has(x.a))
        ? " · Locked selection"
        : "");
  }
  function remove() {
    const selected = rows().filter((x) => selection.has(x.a));
    if (!selected.length || selected.some((x) => x.o.locked)) return;
    modSelection = new Set(selected.map((x) => x.a));
    deleteInstance();
    stamps.push(modHistory.at(-1)?.stamp);
    selection.clear();
    touchProject();
    update();
  }
  function undo() {
    if (!stamps.length || modHistory.at(-1)?.stamp !== stamps.at(-1)) return;
    annotationStep(false);
    stamps.pop();
    selection = new Set(
      selectedEntries()
        .filter((x) => !x.o.type)
        .map((x) => x.a),
    );
    update();
  }
  function fit() {
    for (const p of panels) {
      p.pan = [0, 0];
      p.factor = 1;
      p.sliceKey = null;
    }
    update();
  }
  tools.append(
    deskButton("Fit", fit),
    deskButton("Clear", () => {
      selection.clear();
      update();
    }),
    deskButton("Undo delete", undo),
    deskButton("Delete selected", remove),
  );
  for (const panel of panels) {
    const { c } = panel;
    c.oncontextmenu = (e) => e.preventDefault();
    c.onwheel = (e) => {
      e.preventDefault();
      panel.factor = clamp(
        panel.factor * Math.exp(-Math.sign(e.deltaY) * 0.15),
        0.25,
        50,
      );
      update();
    };
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId);
      dragInfo = {
        panel,
        button: e.button,
        x: e.offsetX,
        y: e.offsetY,
        u: e.offsetX,
        v: e.offsetY,
        add: e.ctrlKey || e.shiftKey || e.metaKey,
      };
    };
    c.onpointermove = (e) => {
      const d = dragInfo;
      if (!d || d.panel !== panel) return;
      const dx = e.offsetX - d.u,
        dy = e.offsetY - d.v;
      d.u = e.offsetX;
      d.v = e.offsetY;
      if (d.button === 2) {
        angle += dx * 0.008;
        elevation = clamp(elevation + dy * 0.008, -1.57, 1.57);
      }
      if (d.button === 1) {
        panel.pan[0] += dx;
        panel.pan[1] += dy;
      }
      update();
    };
    c.onpointercancel = () => {
      dragInfo = null;
      update();
    };
    c.onpointerup = (e) => {
      const d = dragInfo;
      dragInfo = null;
      if (!d || d.button !== 0) return;
      const u = e.offsetX,
        v = e.offsetY,
        single = Math.hypot(d.x - u, d.y - v) < 4;
      const dist = (p) => Math.hypot(p.x - u, p.y - v);
      const hit = single
        ? panel.points
            .filter((p) => dist(p) <= 11)
            .sort((a, b) => dist(a) - dist(b) || b.z - a.z)
            .slice(0, 1)
        : panel.points.filter(
            (p) => (d.x - p.x) * (u - p.x) <= 0 && (d.y - p.y) * (v - p.y) <= 0,
          );
      if (!d.add) selection.clear();
      for (const pt of hit)
        if (single && d.add && selection.has(pt.a)) selection.delete(pt.a);
        else selection.add(pt.a);
      if (single && hit.length)
        P = hit[0].p.map((n, i) => clamp(Math.round(n), 0, D[i] - 1));
      update();
    };
  }
  slider.oninput = () => {
    P[viewPlanes[leftMode.selectedIndex][2]] = +slider.value;
    update();
  };
  leftMode.onchange = fit;
  dlg.onkeydown = (e) => {
    e.stopPropagation();
    if (e.ctrlKey && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
      leftMode.selectedIndex =
        (leftMode.selectedIndex + (e.key === "ArrowLeft" ? 3 : 1)) % 4;
      fit();
    } else if (e.key === "Delete") {
      if (!e.repeat) remove();
    } else if (e.ctrlKey && e.code === "KeyZ") undo();
    else return;
    e.preventDefault();
  };
  new ResizeObserver(update).observe(dlg);
  dlg.onclose = () => {
    dragInfo = null;
    modSelection = selection;
    const first = selectedEntries()[0];
    modAnchor = first?.a || null;
    if (first) modChoose(first.o, first.i, false, null, true);
    else {
      instance = -1;
      modUpdate();
    }
    for (const p of panels) {
      p.points = [];
      p.slice = null;
      p.sliceKey = null;
    }
    render();
  };
  function open() {
    if (!volume || switching || annDraft || !projectAllowed()) return;
    if (!modOn) modelMode(true);
    if (!modOn) return;
    selection = new Set();
    stamps = [];
    leftMode.selectedIndex = 3;
    dlg.showModal();
    fit();
  }
  $("#renderStyle").before(deskButton("View particles", open, "viewParticles"));
  $("#annReview").after(deskButton("View particles", open, "modelParticles"));
})();
