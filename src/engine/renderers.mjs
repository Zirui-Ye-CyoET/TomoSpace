import { createRenderer } from "./webgl.mjs";
export function planes(canvas, shaders, onState, read) {
  return createRenderer(
    {
      canvas,
      onState,
      options: { alpha: true, antialias: true, depth: true },
      vertex: shaders["plane.vert"],
      fragment: shaders["plane.frag"],
    },
    ({ gl, program, texture, buffer }) => {
      const textures = new Map(),
        limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
      gl.enableVertexAttribArray(1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      return (g, w, h, faces) => {
        const D = read();
        if (
          gl.isContextLost() ||
          faces.some((f) => Math.max(f.img.width, f.img.height) > limit)
        )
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
              f.img,
            );
            if (gl.getError() !== gl.NO_ERROR) return false;
            slot.revision = f.revision;
          }
          const vertices = [];
          for (const p of f.corners) {
            const [x, y, z] = f.project(p);
            vertices.push(
              (x * 2) / w - 1,
              1 - (y * 2) / h,
              -z,
              p[f.i] / D[f.i],
              1 - p[f.j] / D[f.j],
            );
          }
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array(vertices),
            gl.STREAM_DRAW,
          );
          gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
        }
        g.drawImage(canvas, 0, 0);
        return true;
      };
    },
  );
}
export function volume(canvas, shaders, onState, read) {
  return createRenderer(
    {
      canvas,
      onState,
      options: {
        preserveDrawingBuffer: true,
        antialias: false,
        premultipliedAlpha: true,
      },
      vertex: shaders["volume.vert"],
      fragment: shaders["volume.frag"],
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
        new Uint8Array(1),
      );
      gl.activeTexture(gl.TEXTURE0);
      let uploadKey, frameKey, size, lastLabels;
      return (
        v,
        w,
        h,
        lo,
        hi,
        units,
        m,
        right,
        down,
        toward,
        preview = null,
      ) => {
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
          color,
        } = read();
        const bandLocal = preview ? [preview.low, preview.high] : band;
        const shape = hi.map((n, i) => n - lo[i]),
          key = [
            preview ? "review" + preview.id : textureRevision,
            ...lo,
            ...hi,
          ].join();
        if (uploadKey !== key) {
          const limit = Math.min(512, gl.getParameter(gl.MAX_3D_TEXTURE_SIZE));
          const factor = Math.max(
            1,
            Math.cbrt((shape[0] * shape[1] * shape[2]) / 16777216),
          );
          size = shape.map((n) =>
            Math.min(limit, Math.max(1, Math.floor(n / factor))),
          );
          if (preview) size = [preview.w, preview.h, preview.d];
          const field = preview
            ? Float32Array.from(preview.samples)
            : packDensity(lo, hi, size);
          gl.texImage3D(
            target,
            0,
            gl.R32UI,
            ...size,
            0,
            gl.RED_INTEGER,
            gl.UNSIGNED_INT,
            new Uint32Array(field.buffer),
          );
          if (gl.getError() !== gl.NO_ERROR)
            throw Error("Density texture unavailable");
          uploadKey = key;
        }
        const opacity = preview ? preview.opacity / 100 : alpha,
          polarity = preview ? -1 : sign;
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
              selectionGrid(lo, hi, size),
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
          polarity,
        ].join();
        const scale = Math.min(1, Math.sqrt(540000 / (w * h)));
        const W = Math.max(1, Math.round(w * scale)),
          H = Math.max(1, Math.round(h * scale));
        // Reuse the same fragment program, pixel center and texture for depth picking.
        // Encode a 27-bit grid index in RGBA8, reserving transparent black for a miss.
        v.sampleAt = (x, y) => {
          const X = Math.floor((x * W) / w),
            Y = H - 1 - Math.floor((y * H) / h);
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
          const n =
            bytes[0] +
            256 * bytes[1] +
            65536 * bytes[2] +
            16777216 * (bytes[3] - 128);
          return [
            n % size[0],
            Math.floor(n / size[0]) % size[1],
            Math.floor(n / (size[0] * size[1])),
          ].map((a, i) => lo[i] + Math.floor(((a + 0.5) * shape[i]) / size[i]));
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
            H * (0.5 - v.pan[1] / h),
          );
          for (const [name, dir, mul] of [
            ["dx", right, w / W / m],
            ["dy", down, h / H / m],
            ["ray", toward, -1],
          ]) {
            gl.uniform3fv(
              loc(name),
              dir.map((d, i) => (mul * d) / (units[i] * shape[i])),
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
              color
                .slice(1)
                .match(/../g)
                .map((v) => parseInt(v, 16) / 255),
            );
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (gl.getError() !== gl.NO_ERROR)
            throw Error("Volume rendering failed");
          frameKey = frame;
        }
        v.g.drawImage(canvas, 0, 0, w, h);
        return size;
      };
    },
  );
}
