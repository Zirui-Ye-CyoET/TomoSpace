(() => {
  const dlg = deskDialog(
    "particles81",
    "View particles",
    '<div class="deskPanes"><section><div class="line"></div><canvas></canvas></section><section><div class="line">3D overview · <b style="color:#E06C75">X</b><b style="color:#56B6C2">Y</b><b style="color:#61AFEF">Z</b> · Center-only picks have no arrows</div><canvas></canvas></section></div><output></output><p>Click to select · Ctrl / Shift adds · Left drag to rotate in 3D · Shift + drag to box-select · Middle drag to pan · Wheel to zoom · Ctrl + ← / → switches view · Delete removes selected picks · Ctrl+Z undoes</p>',
  );
  const tools = dlg.firstChild.children[1],
    note = dlg.querySelector("output");
  const leftMode = deskSelect(["XY", "XZ", "YZ", "3D"], 3);
  leftMode.id = "particlePlane";
  const gesture=deskSelect(['Orbit','Box select'],0);
  gesture.id='particleGesture';
  gesture.title='3D left drag action';
  tools.append(gesture);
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
    redraw: update,
    pan: [0, 0],
    factor: 1,
    s: document.createElement("span"),
  }));
  let dragInfo = null,
    stamps = [],
    repaint = 0,
    selectionDirty=false,viewAngle=0,viewElevation=0,feedback="",
    selection = new Set();
  function rows() {
    const picks=[],curves=[];
    for(const o of objects)if(o.shown)o.items.forEach((a,i)=>{
      if(!a.length)return;
      if(o.type){curves.push({o,a});return}
      const r=o.records?.[i];
      if(!ParticleStyle.hide(r)&&inCrop(a[0]))picks.push({o,i,a,p:a[0],r});
    });
    return {picks,curves};
  }
  // Clip segments in voxel-center space so traces crossing the crop survive.
  function drawCurves(g,curves,project,lo,hi,plane,units){
    const low=lo.map(x=>x-.5),high=hi.map(x=>x-.5);
    if(plane){
      const k=plane[2];low[k]=P[k]-.5;high[k]=P[k]+.5;
    }
    for(const {o,a} of curves){
      const path=Runtime.tracePath(a,units,o.type===1&&o.smooth);
      if(path.length<2)continue;
      g.beginPath();
      const end=path.length+Number(o.type===2&&!o.open);
      for(let j=1;j<end;j++){
        const start=path[j-1],next=path[j%path.length],delta=next.map((x,k)=>x-start[k]);
        let t0=0,t1=1;
        for(let k=0;k<3;k++){
          if(!delta[k]){
            if(start[k]<low[k]||start[k]>high[k])t1=-1;
            continue;
          }
          const u=(low[k]-start[k])/delta[k],v=(high[k]-start[k])/delta[k];
          t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));
        }
        if(t0>t1)continue;
        const at=t=>project(start.map((x,k)=>x+t*delta[k]));
        const [x,y]=at(t0),[u,v]=at(t1);
        g.moveTo(x,y);g.lineTo(u,v);
      }
      ParticleInk.stroke(g,o.color,Math.min(3,o.width||1.5));
    }
  }
  function nearest(panel,x,y){
    let best=null,dist=Infinity;
    for(const p of panel.points){
      const d=(x-p.x)**2+(y-p.y)**2;
      if(d>p.tolerance**2)continue;
      if(!best||p.depth>best.depth||(p.depth===best.depth&&d<dist)){best=p;dist=d}
    }
    return best;
  }
  function changeSelection(next){
    if(next.size===selection.size&&[...next].every(a=>selection.has(a)))return;
    selection=next;selectionDirty=true;feedback="";
  }
  function update() {
    if (!repaint)
      repaint = requestAnimationFrame(() => {
        repaint = 0;
        if (dlg.open) paint();
      });
  }
  function arrow(g, x, y, dx, dy, color) {
    const len=Math.sqrt(dx*dx+dy*dy);
    if(len<5)return;
    const a=dx/len,b=dy/len,u=x+dx,v=y+dy;
    g.beginPath();
    g.moveTo(x+a*4,y+b*4);g.lineTo(u,v);
    g.moveTo(u-4*a-2*b,v-4*b+2*a);g.lineTo(u,v);
    g.lineTo(u-4*a+2*b,v-4*b-2*a);
    ParticleInk.stroke(g,color,1.25);
  }
  function paint() {
    const {picks:data,curves} = rows(),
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
        w = Math.max(10,c.clientWidth),h = Math.max(10,c.clientHeight);
      const d=window.devicePixelRatio||1;
      if(c.width!==Math.round(w*d))c.width=Math.round(w*d);
      if(c.height!==Math.round(h*d))c.height=Math.round(h*d);
      g.setTransform(d,0,0,d,0,0);
      let px=1;
      g.fillStyle = "#070e17";
      g.fillRect(0, 0, w, h);
      const flat = !panel.i && plane;
      let project;
      if (flat) {
        const [i, j, k] = plane,
          W = hi[i]-lo[i],
          H = hi[j]-lo[j],
          m = Math.min(w / (W * units[i]), h / (H * units[j])) * factor;
        const fx = m * units[i],
          fy = m * units[j],
          x = w / 2 + pan[0] - (W * fx) / 2,
          y = h / 2 + pan[1] - (H * fy) / 2;
        px=fx;
        project = (p) => [
          x + (p[i]-lo[i] + 0.5) * fx,
          y + (hi[j] - p[j] - 0.5) * fy,
          p[k] - P[k],
        ];
        const key=[mode,P[k],...lo,...hi].join();
        if(panel.sliceKey!==key){
          panel.sliceKey=key;
          panel.load?.abort();
          const img=panel.slice=document.createElement("canvas");
          if(volume.streaming){
            const ctrl=panel.load=new AbortController();
            deskPlane(img,volume.entry||currentTomo,mode,P[k],ctrl.signal,Math.max(D[i],D[j]))
              .then(()=>{if(!ctrl.signal.aborted)update()})
              .catch(e=>{if(!ctrl.signal.aborted)note.textContent=e.message});
          }else{
            const step=Math.max(1,Math.max(W,H)/1536),iw=Math.ceil(W/step),ih=Math.ceil(H/step);
            grayCanvas(img,iw,ih,(u,v)=>127.5+255*(voxel(volume,
              (lo[i]+Math.floor(u*W/iw))*volume.stride[i]+
              (lo[j]+Math.floor(v*H/ih))*volume.stride[j]+P[k]*volume.stride[k]
            )-volume.center)/volume.width);
          }
        }
        if(volume.streaming){
          const img=panel.slice,sx=img.width/D[i],sy=img.height/D[j];
          g.drawImage(img,lo[i]*sx,(D[j]-hi[j])*sy,W*sx,H*sy,x,y,W*fx,H*fy);
        }else g.drawImage(panel.slice,x,y,W*fx,H*fy);
      } else {
        panel.zoom = null;
        Runtime.camera(panel, w, h, lo, hi, units, viewAngle, viewElevation);
        panel.zoom = panel.fit * factor;
        const cam = Runtime.camera(
          panel,
          w,
          h,
          lo,
          hi,
          units,
          viewAngle,
          viewElevation,
        );
        project = (p) => cam.proj(p.map((n) => n + 0.5));
        if (!panel.i) {
          g.save();
          scene(panel,w,h,viewAngle,viewElevation);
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
      drawCurves(g,curves,project,lo,hi,flat,units);
      panel.points = [];
      for (const row of data) {
        const { a, p, r, o } = row,
          [x, y, z] = project(p),
          active = selection.has(a);
        if (flat && Math.abs(z) > Math.max(1, o.size || 1) && !active) continue;
        if (x < 0 || x > w || y < 0 || y > h) continue;
        const radius=flat?Math.sqrt(Math.max(0,o.size**2-z*z))*px:3.5;
        if(flat&&!radius&&!active)continue;
        const depth=flat?-Math.abs(z):z;
        const tolerance=flat?Math.max(6,radius+3):clamp(4+o.size*panel.zoom,6,12);
        panel.points.push({...row,x,y,z,depth,tolerance});
        g.lineWidth = active ? 2 : 1.25;
        if (panel.i && r?.tail) {
          try {
            const frame = Runtime.relFrame(r,units);
            frame.forEach((v, i) => {
              const [u, b] = project(p.map((n, k) => n + v[k] / units[k]));
              const m = (active ? 32 : 19) / panel.zoom;
              arrow(
                g,
                x,
                y,
                (u - x) * m,
                (b - y) * m,
                SliceHUD.axes[i],
              );
            });
          } catch {}
        }
        const tint=globalThis.cleanTint?.(r),color=tint||ParticleStyle.base(o,r);
        if(radius>0||active)ParticleInk.halo(g,d,x,y,radius||3,flat?z:0,o.size,color,tint,active,panel.hover===a);
        if(flat&&radius>0&&r?.head&&r.tail){
          const [u,v,k]=project(r.head),[a,b,l]=project(r.tail);
          ParticleInk.chevron(g,x,y,radius,u-a,v-b,k-l,color);
        }
      }
      if (dragInfo?.panel === panel && dragInfo.button === 0) {
        const { x, y, u, v } = dragInfo;
        g.strokeStyle = "#64ffdf";
        g.fillStyle = "#3cdbc52a";
        g.fillRect(x, y, u - x, v - y);
        g.strokeRect(x, y, u - x, v - y);
      }
    }
    note.textContent = feedback ||
      data.length +
      " visible particles · " +
      selection.size +
      " selected" +
      (data.some((x) => x.o.locked && selection.has(x.a))
        ? " · Locked selection"
        : "");
  }
  function remove() {
    const selected=rows().picks.filter(x=>selection.has(x.a));
    const unlocked=selected.filter(x=>!x.o.locked);
    const skipped=selected.length-unlocked.length;
    feedback=skipped?"Skipped "+skipped+" locked particle(s)":"";
    if(!unlocked.length){update();return}
    modSelection=new Set(unlocked.map(x=>x.a));
    deleteInstance();
    stamps.push(modHistory.at(-1)?.stamp);
    for(const x of unlocked)selection.delete(x.a);
    selectionDirty=true;
    touchProject();
    update();
  }
  function undo() {
    if (!stamps.length || modHistory.at(-1)?.stamp !== stamps.at(-1)) return;
    feedback="";selectionDirty=true;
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
      changeSelection(new Set());
      update();
    }),
    deskButton("Undo delete", undo),
    deskButton("Delete selected", remove),
  );
  for (const panel of panels) {
    const { c } = panel;
    c.tabIndex=-1;
    c.style.touchAction='none';
    c.style.overscrollBehavior='contain';
    c.onauxclick=e=>e.preventDefault();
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
      e.preventDefault();
      if(dragInfo||e.button>2)return;
      c.focus({preventScroll:true});
      c.setPointerCapture(e.pointerId);
      dragInfo = {
        panel,
        id:e.pointerId,
        orbit:e.button===0&&(panel.i||leftMode.selectedIndex===3)&&!gesture.selectedIndex&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey,
        button: e.button,
        x: e.offsetX,
        y: e.offsetY,
        u: e.offsetX,
        v: e.offsetY,
        add: e.ctrlKey || e.shiftKey || e.metaKey,
      };
    };
    c.onpointerleave=()=>{if(panel.hover){panel.hover=null;update()}};
    c.onpointermove = (e) => {
      if(!dragInfo){
        const target=nearest(panel,e.offsetX,e.offsetY)?.a||null;
        if(target!==panel.hover){panel.hover=target;update()}
        return;
      }
      const d = dragInfo;
      if (!d || d.panel !== panel||d.id!==e.pointerId) return;
      if(d.orbit&&d.button===0){
        if(Math.hypot(e.offsetX-d.x,e.offsetY-d.y)<4)return;
        d.button=2;
      }
      const dx = e.offsetX - d.u,
        dy = e.offsetY - d.v;
      d.u = e.offsetX;
      d.v = e.offsetY;
      if (d.button === 2) {
        viewAngle += dx * 0.008;
        viewElevation = clamp(viewElevation + dy * 0.008, -1.57, 1.57);
      }
      if (d.button === 1) {
        panel.pan[0] += dx;
        panel.pan[1] += dy;
      }
      update();
    };
    c.onlostpointercapture=c.onpointercancel = e => {
      if(dragInfo?.id!==e.pointerId)return;
      dragInfo = null;
      update();
    };
    c.onpointerup = (e) => {
      const d = dragInfo;
      if(d?.id!==e.pointerId)return;
      dragInfo = null;
      if (!d || d.button !== 0) return;
      const u = e.offsetX,
        v = e.offsetY,
        single = Math.hypot(d.x - u, d.y - v) < 4;
      const hit = single
        ? [nearest(panel,u,v)].filter(Boolean)
        : panel.points.filter(
            (p) => (d.x - p.x) * (u - p.x) <= 0 && (d.y - p.y) * (v - p.y) <= 0,
          );
      const next=new Set(d.add?selection:[]);
      for (const pt of hit)
        if (single && d.add && next.has(pt.a)) next.delete(pt.a);
        else next.add(pt.a);
      changeSelection(next);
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
    if(selectionDirty){
      modSelection=new Set(selection);
      const first=selectedEntries()[0];
      modAnchor=first?.a||null;
      modVertex=null;
      if(first)modChoose(first.o,first.i,false,null,true);
      else{instance=-1;modUpdate()}
    }
    for (const p of panels) {
      p.load?.abort();p.hover=null;
      p.ray?.controller?.abort();clearTimeout(p.ray?.hqTimer);p.ray=null;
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
    selection=new Set(modSelection);selectionDirty=false;
    viewAngle=angle;viewElevation=elevation;feedback="";
    stamps = [];
    leftMode.selectedIndex = 3;
    dlg.showModal();
    fit();
  }
  $("#renderStyle").before(deskButton("◎ Particles", open, "viewParticles"));
  $("#annToMask").before(deskButton("View particles", open, "modelParticles"));
})();

