// Live dependencies: $, appState, binEdited, binInfo, browsing, buildProjection, buildStack, chosenViews, currentTomo, densityProfile, drawStartRow, galleryTitle, gridXY, local, mdocStem, mdocs, pngBlob, readMRC, refreshStart, reviewProfile, startDraft, startSpacing, syncGallerySelection, tomos, volume, warmAbort, warming
export function createGallery(ctx) {
  async function warmGallery() {
    ctx.warming = true;
    ctx.warmAbort = ctx.appState.previews.begin();
    const signal = ctx.warmAbort.signal,
      budget = ctx.appState.previews.share(ctx.tomos.length),
      tiles = ctx.gridXY.children;
    const tasks = ctx.appState.previews.queue(
      signal,
      (tile) => Number(tile.entry.stamp?.split(",")[0]) || Infinity,
      load,
    );

    async function load(tile) {
      const t = tile.entry;
      try {
        const file =
          t === ctx.currentTomo
            ? ctx.volume.file
            : await entryFile(t, signal, (f) =>
                tileStatus(tile, 0.04 + 0.31 * f),
              );
        if (signal.aborted) return;
        const start = t.index != null ? 0.35 : 0.04;
        const stack = await decodeGalleryStack(file, ctx.appState.previews.share(ctx.tomos.length), signal, (f) =>
          tileStatus(tile, start + (0.98 - start) * f),
        );
        if (signal.aborted) return;
        for(const [name,field,count] of [["viewPosition","position",3],["viewAngles","angles",3]]){
          const values=t[name];
          if(Array.isArray(values)&&values.length===count&&values.every((v,i)=>Number.isFinite(v)&&(field==="angles"||Number.isInteger(v)&&v>=0&&v<stack.shape[i])))
            stack[field]=values.slice();
        }
        t.stack = stack;
        tileStatus(tile, 1);
        ctx.syncGallerySelection();
        if (ctx.browsing >= 0) {
          const list = ctx.chosenViews(),
            pos = list.indexOf(ctx.browsing);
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
        ctx.appState.previews.retain(tile.entry, budget);
        tileStatus(tile, 0);
      }
      ctx.syncGallerySelection();
      for (let i=0; ;i++) {
        if(i>=tiles.length){
          ctx.$("#summaryTab").disabled = !ctx.tomos.some((t) => t.cover);
          await tasks.drain()
          if(i>=tiles.length)break
        }
        const tile=tiles[i]
        // Keep a small look-ahead of header requests, independent of slice latency.
        if(ctx.local?.streaming)for(let n=i;n<Math.min(i+4,tiles.length);n++){
          const t=tiles[n].entry
          if(!t.streamHeader&&!t.readingHeader&&t.index!=null){
            const row=n
            ctx.inspectInput(t).then(()=>{
              if(!signal.aborted&&ctx.tomos[row]===t&&!ctx.$('#startPage').hidden)ctx.drawStartRow(t,row)
            }).catch(()=>{})
          }
        }
        if (signal.aborted) return;
        const entry = tile.entry,
          plate = tile.firstChild;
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
        if (entry.stack?.remote) tileStatus(tile,1);
        if (!entry.stack) {
          tileStatus(tile, 0.04);
          tasks.add(tile);
        }
        tile.disabled = false;
      }
      ctx.$("#summaryTab").disabled = !ctx.tomos.some((t) => t.cover);
      ctx.syncGallerySelection();
      if (
        !ctx.binEdited &&
        !ctx.$("#startPage").hidden &&
        !ctx.$("#startTools").contains(document.activeElement)
      )
        ctx.refreshStart();
    } finally {
      if (signal.aborted) await tasks.drain();
      ctx.warmAbort = null;
      ctx.warming = false;

      ctx.$("#galleryTotal").textContent = ctx.tomos.length + " tomograms";
      ctx.syncGallerySelection();
    }
  }
  async function decodeGalleryStack(file, budget, signal, progress, original=false) {
    const workerCode =
      document.getElementById("science").textContent +
      "\nconst {chunk,readMRC,voxel}=Science;\n" +
      [
        ctx.buildStack,
        ctx.buildProjection,
        ctx.densityProfile,
        ctx.fitDensityProfile,
        ctx.reviewProfile,
      ]
        .map((fn) => fn.toString())
        .join("\n") +
      `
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
      new Blob([workerCode], { type: "text/javascript" }),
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
    if (!entry.cover && ctx.local?.streaming) await ctx.compactCover(entry,signal);
    if (!entry.cover) {
      const { shape, spacing, z, raw, lo, gain, binTag } = await ctx.readMRC(
        await middleFile(entry, signal),
        null,
        true,
      );
      const [w, h] = shape,
        scale = Math.min(1, 1800 / Math.max(w, h));
      const canvas = document.createElement("canvas");
      const W = (canvas.width = Math.max(1, Math.round(w * scale))),
        H = (canvas.height = Math.max(1, Math.round(h * scale)));
      const graphics = canvas.getContext("2d"),
        pixels = graphics.createImageData(W, H);
      for (let y = 0, n = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          let sum = 0,
            count = 0;
          for (
            let j = Math.floor((y * h) / H);
            j < Math.floor(((y + 1) * h) / H);
            j++
          )
            for (
              let k = Math.floor((x * w) / W);
              k < Math.floor(((x + 1) * w) / W);
              k++
            ) {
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
      const blob = await ctx.pngBlob(canvas);
      entry.cover = { blob, shape, spacing, z, binTag };
    }
    const img = await createImageBitmap(entry.cover.blob);
    const scale = Math.min(
      1,
      (ctx.tomos.length <= 3
        ? 960
        : Math.max(96, Math.min(440, Math.sqrt(16000000 / ctx.tomos.length)))) /
        Math.max(img.width, img.height),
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
      const result = await new window.VolumeAPI(ctx.local.key).full(entry.index,signal);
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
            },
          }),
        );
      }
      f = new File([await new Response(stream).blob()], entry.name, {
        lastModified: Number(result.headers.get("X-Modified")),
      });
    } else f = entry.handle ? await entry.handle.getFile() : entry.file;
    if (reconcileHeader) f=reconcileHeader(f,[f.size,f.lastModified].join());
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
          const res = await new window.VolumeAPI(ctx.local.key).range(entry.index,a,b,signal);
          if (!res.ok) throw Error("Cannot read slice");
          file.size = Number(res.headers.get("X-File-Size"));
          const stamp = [file.size, res.headers.get("X-Modified")].join();
          if (entry.stamp && entry.stamp !== stamp)
            throw Error("File changed · Add it again");
          entry.stamp = stamp;
          return res.arrayBuffer();
        },
      }),
    };
    return file;
  }
  function tileStatus(tile, f) {
    const ready = !!tile.entry.stack;
    tile.style.setProperty("--alpha", ready ? 1 : 0.25 + 0.74 * Math.max(0, f));
    tile.querySelector(".progress").textContent = ready
      ? tile.entry.stack.remote ? "Preview" : tile.entry.stack.full ? "✓ Ready" : "Preview"
      : f < 0
        ? "Unavailable"
        : Math.floor(99 * f) + "%";
    const nav = tile.querySelector(".cardNav");
    nav.tabIndex = ready ? 0 : -1;
    nav.setAttribute("aria-disabled", !ready);
  }
  function matchMdoc(t) {
    if (!t.cover || t.previous) return;
    const name = ctx.mdocStem(t.originalName);
    const hits = ctx.mdocs
      .map((record) => {
        const keys = [record.name, record.imagefile || ""].map(ctx.mdocStem);
        const parts = keys.filter(
          (k) =>
            k &&
            name
              .split(k)
              .some(
                (_, i, a) =>
                  i < a.length - 1 &&
                  !/[a-z0-9]$/.test(a[i]) &&
                  !/^[a-z0-9]/.test(a[i + 1]),
              ),
        );
        return {
          record,
          score: Math.max(
            0,
            ...parts.map((k) => (k === name ? 1e6 : k.length)),
          ),
        };
      })
      .filter((h) => h.score)
      .sort((a, b) => b.score - a.score);
    if (!hits.length) return;
    if (hits[1]?.score === hits[0].score) return { note: "Ambiguous MDOC" };
    const r = hits[0].record,
      p = Number(r.pixelspacing),
      camera = Number(r.binning || 1);
    const [w, h] = (r.imagesize || "").split(/\s+/).map(Number),
      [x, y] = t.cover.shape;
    const near = (n) =>
      Number.isFinite(n) && n >= 0.99 && Math.abs(n - Math.round(n)) <= 0.01 * n
        ? Math.round(n)
        : 0;
    const spacing = ctx.startDraft(t).spacing || ctx.startSpacing(t);
    const [vx, vy] = spacing,
      placeholder =
        !(vx > 0 && vy > 0) ||
        (vx === 1 &&
          vy === 1 &&
          p !== 1 &&
          !ctx.startDraft(t).spacing &&
          !t.calibration);
    const viaVoxel = near(vx / p),
      viaSize = near(w / x);
    const factor = placeholder
      ? viaSize === near(h / y)
        ? viaSize
        : 0
      : viaVoxel === near(vy / p)
        ? viaVoxel
        : 0;
    if (
      !factor ||
      !(p > 0 && Number.isFinite(p)) ||
      !(camera > 0 && Number.isFinite(camera))
    )
      return { note: r.name + " · Check voxel size" };
    const input = near(factor * camera);
    if (!input) return { note: r.name + " · Check binning" };
    return {
      input,
      spacing: placeholder ? Array(3).fill(p * factor) : undefined,
      note:
        r.name +
        " · " +
        (placeholder ? "ImageSize" : "Voxel") +
        " · " +
        p +
        " Å · camera " +
        camera +
        "×",
    };
  }
  function inferredSpacing(t, d) {
    return t.mdoc?.input && (d.input || ctx.binInfo(t)) === t.mdoc.input
      ? t.mdoc.spacing
      : undefined;
  }
  return {
    warmGallery,
    decodeGalleryStack,
    prepareMiddle,
    entryFile,
    middleFile,
    tileStatus,
    matchMdoc,
    inferredSpacing,
  };
}
